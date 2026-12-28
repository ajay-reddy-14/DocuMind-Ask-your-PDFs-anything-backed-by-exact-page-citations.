import type { ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, FileText, LayoutDashboard, LogOut, Menu, Moon, Plus, Sun, X } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

function Brand() {
  return <Link to="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-gray-900 dark:text-white">
    <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-600 text-white shadow-sm"><BookOpen className="h-5 w-5" strokeWidth={2.3}/></span>
    DocuMind
  </Link>;
}

export function Navbar({ children }: { children: ReactNode }) {
  const { user, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const workspace = isAuthenticated && /^\/(dashboard|documents|chat)(\/|$)/.test(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [logoutError, setLogoutError] = useState('');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);
  useEffect(() => setMenuOpen(false), [pathname]);

  async function handleLogout() {
    setLogoutError('');
    try { await logout(); navigate('/'); } catch { setLogoutError('Could not sign out. Please try again.'); }
  }
  const theme = <button className="icon-button" onClick={() => setDark(d => !d)} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>;
  const navigation = <>
    <NavLink to="/dashboard" className={({isActive}) => 'workspace-nav ' + (isActive ? 'workspace-nav-active' : '')}><LayoutDashboard size={18}/> Overview</NavLink>
    <NavLink to="/documents" className={({isActive}) => 'workspace-nav ' + (isActive || pathname.startsWith('/chat/') ? 'workspace-nav-active' : '')}><FileText size={18}/> Documents</NavLink>
  </>;
  const account = <div className="flex items-center gap-3 border-t pt-4">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-100 font-semibold text-brand-700 dark:bg-brand-900 dark:text-brand-200">{user?.name.trim().charAt(0).toUpperCase() || 'U'}</span>
    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-gray-900 dark:text-white">{user?.name}</p><p className="truncate text-xs text-gray-500 dark:text-gray-400">{user?.email}</p></div>
    <button onClick={handleLogout} className="icon-button" title="Sign out" aria-label="Sign out"><LogOut size={17}/></button>
  </div>;

  if (!workspace) return <>
    <header className="public-header">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
        <Brand/>
        <nav aria-label="Main navigation" className="flex items-center gap-2 sm:gap-3">
          {theme}
          {isAuthenticated ? <Link to="/dashboard" className="btn-primary">Workspace</Link> : <>
            <Link to="/login" className="btn-quiet">Sign in</Link>
            <Link to="/register" className="btn-primary">Get started</Link>
          </>}
        </nav>
      </div>
    </header>
    <main>{children}</main>
  </>;

  return <div className="workspace-layout">
    <aside className="workspace-sidebar" aria-label="Workspace navigation">
      <div className="px-2 pb-10 pt-1"><Brand/></div>
      <Link to="/documents#upload" className="btn-primary w-full justify-start px-4"><Plus size={19}/> New document</Link>
      <nav aria-label="Workspace" className="mt-8 space-y-1">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Workspace</p>
        {navigation}
      </nav>
      <div className="mt-auto">
        <div className="flex items-center justify-between px-2 pb-3 text-sm text-gray-500 dark:text-gray-400"><span>Appearance</span>{theme}</div>
        {logoutError && <p role="alert" className="mb-3 text-xs text-red-600 dark:text-red-400">{logoutError}</p>}
        {account}
      </div>
    </aside>
    <div className="workspace-body">
      <header className="workspace-topbar">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" className="icon-button lg:hidden" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="mobile-workspace-menu" onClick={() => setMenuOpen(o => !o)}>{menuOpen ? <X size={22}/> : <Menu size={22}/>}</button>
          <span className="hidden text-sm font-medium text-gray-500 dark:text-gray-400 sm:inline">My workspace</span>
          <span className="lg:hidden sm:hidden"><Brand/></span>
          <span className="hidden text-gray-300 sm:inline">/</span>
          <span className="hidden truncate text-sm font-semibold text-gray-900 dark:text-white sm:inline">{pathname.startsWith('/chat') ? 'Chat' : pathname.startsWith('/documents') ? 'Documents' : 'Overview'}</span>
        </div>
        <div className="flex items-center gap-2">{theme}<Link to="/documents#upload" className="btn-secondary hidden sm:inline-flex"><Plus size={16}/> Upload PDF</Link></div>
      </header>
      {menuOpen && <div id="mobile-workspace-menu" className="mobile-workspace-menu lg:hidden">
        <nav aria-label="Mobile workspace" className="space-y-1">{navigation}</nav>
        <Link to="/documents#upload" onClick={() => setMenuOpen(false)} className="btn-primary mt-4 w-full"><Plus size={18}/> New document</Link>
        <div className="mt-5">{logoutError && <p role="alert" className="text-xs text-red-600">{logoutError}</p>}{account}</div>
      </div>}
      <main className="workspace-main">{children}</main>
    </div>
  </div>;
}
