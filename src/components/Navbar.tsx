import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { getAdminToken } from '../lib/api';

export function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const isAdminLoggedIn = Boolean(getAdminToken());

  const navLinks = [
    { label: 'Home', to: '/' },
    { label: 'Join Game', to: '/join' },
    { label: 'Leaderboard', to: '/leaderboard' },
    { label: 'Organizer', to: isAdminLoggedIn ? '/admin' : '/admin/login' },
  ];

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/';
    return location.pathname.startsWith(to);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070B19]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Puzzle Arena
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
          {navLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`whitespace-nowrap shrink-0 transition-colors duration-150 ${
                isActive(item.to)
                  ? 'text-indigo-400 underline underline-offset-8 decoration-2 decoration-indigo-500'
                  : 'text-slate-300 hover:text-white hover:underline hover:underline-offset-8'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden md:flex items-center shrink-0">
          <Link
            to="/join"
            className="inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 hover:from-indigo-500 hover:to-violet-500 transition-all duration-150 whitespace-nowrap shrink-0"
          >
            Enter Arena
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800/70 hover:text-white"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-800 bg-[#0B1124] px-4 py-4 space-y-2">
          {navLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium ${
                isActive(item.to)
                  ? 'bg-indigo-600/15 text-indigo-300'
                  : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
              }`}
            >
              {item.label}
            </Link>
          ))}
          <Link
            to="/join"
            onClick={() => setMobileOpen(false)}
            className="mt-2 flex min-h-[44px] items-center justify-center rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white"
          >
            Enter Arena
          </Link>
        </div>
      )}
    </header>
  );
}
