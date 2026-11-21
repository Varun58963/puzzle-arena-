import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  ImagePlus,
  Images,
  PlusSquare,
  Gamepad2,
  Users,
  ClipboardList,
  Trophy,
  UserCog,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { api, getAdminToken, setAdminToken } from '../lib/api';
import type { AdminProfile } from '../types/arena';

interface AdminLayoutProps {
  title: string;
  breadcrumb?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function AdminLayout({ title, breadcrumb, actions, children }: AdminLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [checking, setChecking] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      navigate('/admin/login', { replace: true });
      return;
    }
    api
      .get<{ admin: AdminProfile }>('/api/admin/me', { adminAuth: true })
      .then((res) => {
        setAdmin(res.admin);
        setChecking(false);
      })
      .catch(() => {
        setAdminToken(null);
        navigate('/admin/login', { replace: true });
      });
  }, [navigate]);

  const handleLogout = () => {
    setAdminToken(null);
    navigate('/admin/login');
  };

  const navItems = [
    { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, exact: true },
    { label: 'Scoreboard', to: '/admin/scoreboard', icon: Trophy, exact: true },
    { label: 'Create Puzzle', to: '/admin/puzzles/create', icon: ImagePlus, exact: true },
    { label: 'Manage Puzzles', to: '/admin/puzzles', icon: Images, exact: true },
    { label: 'Create Game', to: '/admin/games/create', icon: PlusSquare, exact: true },
    { label: 'Manage Games', to: '/admin/games', icon: Gamepad2, exact: false },
    { label: 'Participants', to: '/admin/participants', icon: Users, exact: true },
    { label: 'Results', to: '/admin/results', icon: ClipboardList, exact: true },
    { label: 'Leaderboard', to: '/leaderboard', icon: Trophy, exact: false },
    { label: 'Admin Profile', to: '/admin/profile', icon: UserCog, exact: true },
  ];

  const isNavActive = (to: string, exact: boolean) => {
    if (to === '/admin/games') {
      return (
        location.pathname === '/admin/games' ||
        (location.pathname.startsWith('/admin/games/') &&
          location.pathname !== '/admin/games/create')
      );
    }
    return exact ? location.pathname === to : location.pathname.startsWith(to);
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#070B19] flex items-center justify-center text-sm text-slate-400">
        Verifying organizer session...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070B19] arena-grid-bg text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/80 bg-[#0A1022]/90 backdrop-blur-md">
        <div className="flex h-16 items-center px-6 border-b border-slate-800/80">
          <Link to="/" className="font-display text-lg font-bold tracking-tight text-white">
            Puzzle Arena
          </Link>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.to, item.exact);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800/80 p-4 space-y-3">
          <Link to="/admin/profile" className="block px-2 group">
            <p className="text-sm font-semibold text-white truncate group-hover:text-indigo-300">
              {admin?.name}
            </p>
            <p className="text-xs text-slate-400 truncate">{admin?.email}</p>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/60 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-rose-950/50 hover:text-rose-200 hover:border-rose-800/60 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-[#0A1022] border-r border-slate-800 flex flex-col">
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-800">
              <Link to="/" className="font-display text-lg font-bold text-white">
                Puzzle Arena
              </Link>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.to, item.exact);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium ${
                      active
                        ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[44px] rounded-xl border border-rose-900/50 bg-rose-950/30 text-xs font-medium text-rose-200"
              >
                Logout
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B19]/85 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open menu"
                className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                {breadcrumb && (
                  <p className="text-xs text-slate-400 truncate">{breadcrumb}</p>
                )}
                <h1 className="font-display text-lg sm:text-xl font-semibold text-white truncate">
                  {title}
                </h1>
              </div>
            </div>
            {actions && <div className="flex items-center gap-3 shrink-0">{actions}</div>}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
