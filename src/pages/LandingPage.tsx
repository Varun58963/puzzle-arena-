import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock, Puzzle as PuzzleIcon, Smartphone, Trophy } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { api } from '../lib/api';
import type { Game, Puzzle } from '../types/arena';

export function LandingPage() {
  const navigate = useNavigate();
  const [gameCode, setGameCode] = useState('');
  const [puzzles, setPuzzles] = useState<Puzzle[]>([]);
  const [openGames, setOpenGames] = useState<Game[]>([]);

  useEffect(() => {
    api
      .get<{ puzzles: Puzzle[]; openGames: Game[] }>('/api/public/showcase')
      .then((res) => {
        setPuzzles(res.puzzles);
        setOpenGames(res.openGames);
      })
      .catch(() => {});
  }, []);

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = gameCode.trim().toUpperCase();
    if (!cleaned) {
      navigate('/join');
      return;
    }
    navigate(`/join/${cleaned}`);
  };

  return (
    <div className="min-h-screen bg-[#070B19] arena-grid-bg text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero Split */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-wide text-indigo-300 mb-4">
                IT Manager Competition · Live Multi-Device Jigsaw Arena
              </p>

              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] max-w-xl [text-wrap:balance]">
                Assemble IT emblems faster than the competition.
              </h1>

              <p className="mt-5 text-base text-slate-300 leading-relaxed max-w-xl">
                Join an active competition round from your mobile phone using an organizer game
                code. Solve curved interlocking jigsaw pieces under live server-synced countdown
                timing.
              </p>

              <form
                onSubmit={handleQuickJoin}
                className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-lg"
              >
                <input
                  type="text"
                  value={gameCode}
                  onChange={(e) => setGameCode(e.target.value.toUpperCase())}
                  placeholder="Enter game code (e.g. PA7X9K)"
                  maxLength={10}
                  className="flex-1 min-h-[48px] rounded-xl border border-slate-700/90 bg-slate-900/90 px-4 text-sm font-mono uppercase tracking-wider text-white placeholder:text-slate-500 placeholder:normal-case placeholder:tracking-normal focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 hover:from-indigo-500 hover:to-violet-500 transition-all whitespace-nowrap shrink-0"
                >
                  <span>Join Round</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-6 flex flex-wrap items-center gap-6 text-sm text-slate-400">
                <Link
                  to="/admin/login"
                  className="text-slate-300 hover:text-white underline underline-offset-4 decoration-slate-600 hover:decoration-indigo-400 transition-colors"
                >
                  Organizer Console
                </Link>
                <span aria-hidden="true">·</span>
                <Link
                  to="/leaderboard"
                  className="text-slate-300 hover:text-white underline underline-offset-4 decoration-slate-600 hover:decoration-indigo-400 transition-colors"
                >
                  Live Standings
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0B1228] shadow-2xl min-h-[280px]">
                <img
                  src="/src/assets/images/arena_showcase_banner_1795068156196.jpg"
                  alt="Isometric interlocking jigsaw emblem of Puzzle Arena"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070B19]/90 via-[#070B19]/20 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Authentic Curved Jigsaw Engine
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Interlocking tabs and blanks · Touch and pointer snap locking
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Feature Strip */}
          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-panel rounded-2xl p-5">
              <PuzzleIcon className="h-5 w-5 text-indigo-400 mb-3" />
              <h2 className="font-display text-base font-semibold text-white">
                4 to 36 Pieces
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Curved Bezier jigsaw cuts generated per round seed for fair competition.
              </p>
            </div>
            <div className="glass-panel rounded-2xl p-5">
              <Smartphone className="h-5 w-5 text-violet-400 mb-3" />
              <h2 className="font-display text-base font-semibold text-white">
                Mobile Touch Ready
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Independent sessions per participant with responsive single-finger dragging.
              </p>
            </div>
            <div className="glass-panel rounded-2xl p-5">
              <Clock className="h-5 w-5 text-sky-400 mb-3" />
              <h2 className="font-display text-base font-semibold text-white">
                Server-Synced Timer
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Pause, resume, and automatic timeout locking validated on the server.
              </p>
            </div>
            <div className="glass-panel rounded-2xl p-5">
              <Trophy className="h-5 w-5 text-emerald-400 mb-3" />
              <h2 className="font-display text-base font-semibold text-white">
                Ranked CSV Export
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Higher score first with faster completion time tie-breakers and instant export.
              </p>
            </div>
          </div>
        </section>

        {/* Active Rounds & Sample IT Emblems */}
        <section className="border-t border-slate-800/80 bg-[#090E20]/70 py-14">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
            {openGames.length > 0 && (
              <div>
                <div className="flex items-center justify-between gap-4 mb-5">
                  <h2 className="font-display text-xl font-semibold text-white">
                    Open Competition Rounds
                  </h2>
                  <Link
                    to="/leaderboard"
                    className="text-sm font-medium text-indigo-400 hover:text-indigo-300"
                  >
                    All Leaderboards
                  </Link>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {openGames.map((g) => (
                    <div
                      key={g.id}
                      className="glass-panel rounded-2xl p-5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <h3 className="font-semibold text-white truncate">{g.title}</h3>
                        <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                          {g.gameCode} · {g.difficulty} pcs · {g.durationSeconds}s · {g.status}
                        </p>
                      </div>
                      <Link
                        to={`/join/${g.gameCode}`}
                        className="shrink-0 rounded-xl bg-indigo-600/20 border border-indigo-500/30 px-3.5 py-2 text-xs font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white transition-colors"
                      >
                        Join
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {puzzles.length > 0 && (
              <div>
                <h2 className="font-display text-xl font-semibold text-white mb-5">
                  Featured IT Challenge Emblems
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {puzzles.slice(0, 3).map((p) => (
                    <div
                      key={p.id}
                      className="glass-panel rounded-2xl overflow-hidden flex items-center gap-4 p-4"
                    >
                      <img
                        src={p.imageUrl}
                        alt={p.title}
                        referrerPolicy="no-referrer"
                        className="h-20 w-20 rounded-xl object-cover bg-slate-900 shrink-0 border border-slate-800"
                      />
                      <div className="min-w-0">
                        <h3 className="font-semibold text-white truncate">{p.title}</h3>
                        <p className="mt-1 text-xs text-slate-400 truncate">
                          {p.category} · {p.defaultDifficulty} pieces · {p.defaultDurationSeconds}s
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-6 px-4 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <p>Puzzle Arena — College IT Manager Competition Platform</p>
          <div className="flex items-center gap-4">
            <Link to="/join" className="hover:text-white">
              Join Game
            </Link>
            <Link to="/leaderboard" className="hover:text-white">
              Leaderboard
            </Link>
            <Link to="/admin/login" className="hover:text-white">
              Organizer Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
