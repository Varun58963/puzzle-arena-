import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ImagePlus, PlusSquare, RotateCcw, ArrowRight } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { AdminScoreboardSection } from '../components/AdminScoreboardSection';
import { api } from '../lib/api';
import type { Game, Result } from '../types/arena';

interface OverviewResponse {
  stats: {
    totalPuzzles: number;
    totalGames: number;
    activeGames: number;
    completedGames: number;
    totalParticipants: number;
    totalResults: number;
  };
  recentGames: Game[];
  recentActivity: {
    id: string;
    type: 'join' | 'result';
    label: string;
    timestamp: string;
  }[];
  resultsOverview: Result[];
  dbMode: string;
}

export function AdminDashboardPage() {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadOverview = () => {
    setLoading(true);
    api
      .get<OverviewResponse>('/api/admin/overview', { adminAuth: true })
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleResetAll = async () => {
    setResetting(true);
    setFeedback(null);
    try {
      const res = await api.post<{ message: string }>(
        '/api/admin/reset-all-results',
        {},
        { adminAuth: true }
      );
      setFeedback(res.message);
      setResetConfirm(false);
      loadOverview();
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setResetting(false);
    }
  };

  return (
    <AdminLayout
      title="Organizer Dashboard"
      breadcrumb="Puzzle Arena / Overview"
      actions={
        <div className="flex items-center gap-2.5">
          <Link
            to="/admin/puzzles/create"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <ImagePlus className="h-4 w-4" />
            <span>Create Puzzle</span>
          </Link>
          <Link
            to="/admin/games/create"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap"
          >
            <PlusSquare className="h-4 w-4" />
            <span>Create Game</span>
          </Link>
        </div>
      }
    >
      <div className="space-y-8">
        {feedback && (
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-sm text-indigo-200">
            {feedback}
          </div>
        )}

        {/* Required 4 KPIs: Total games, Active games, Total participants, Completed games */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-panel rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-400">Total Games</p>
            <p className="mt-2 font-mono text-3xl font-bold text-white tabular-nums">
              {loading ? '—' : data?.stats.totalGames ?? 0}
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-400">Active Games</p>
            <p className="mt-2 font-mono text-3xl font-bold text-indigo-400 tabular-nums">
              {loading ? '—' : data?.stats.activeGames ?? 0}
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-400">Total Participants</p>
            <p className="mt-2 font-mono text-3xl font-bold text-sky-400 tabular-nums">
              {loading ? '—' : data?.stats.totalParticipants ?? 0}
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-5">
            <p className="text-xs font-medium text-slate-400">Completed Games</p>
            <p className="mt-2 font-mono text-3xl font-bold text-emerald-400 tabular-nums">
              {loading ? '—' : data?.stats.completedGames ?? 0}
            </p>
          </div>
        </div>

        {/* Admin-Only Live Scoreboard Section */}
        <AdminScoreboardSection compact />

        {/* Recent Activity & Results Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-6 glass-panel rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
              <h2 className="font-display text-base font-semibold text-white">Recent Activity</h2>
              <Link
                to="/admin/participants"
                className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
              >
                All Participants
              </Link>
            </div>
            {!loading && (!data?.recentActivity || data.recentActivity.length === 0) ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No participant activity yet. Share a game code to start a round.
              </div>
            ) : (
              <ul className="divide-y divide-slate-800/60">
                {data?.recentActivity.map((item) => (
                  <li key={item.id} className="px-6 py-3 flex items-center justify-between gap-4">
                    <span className="text-sm text-slate-200 truncate">{item.label}</span>
                    <span className="text-xs font-mono text-slate-500 shrink-0 tabular-nums">
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="lg:col-span-6 glass-panel rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
              <h2 className="font-display text-base font-semibold text-white">Results Overview</h2>
              <Link
                to="/admin/results"
                className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
              >
                Full Results
              </Link>
            </div>
            {!loading && (!data?.resultsOverview || data.resultsOverview.length === 0) ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No scores recorded yet. Results appear automatically when rounds finish.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800/80 text-xs text-slate-400">
                    <tr>
                      <th className="px-6 py-2.5 font-medium">Participant</th>
                      <th className="px-4 py-2.5 font-medium">Round</th>
                      <th className="px-4 py-2.5 font-medium text-right">Score</th>
                      <th className="px-6 py-2.5 font-medium text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {data?.resultsOverview.map((r) => (
                      <tr key={r.id}>
                        <td className="px-6 py-3 font-medium text-white">
                          {r.participantName}{' '}
                          <span className="text-xs font-mono text-slate-400">
                            ({r.participantCode})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">{r.gameTitle}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-indigo-300 tabular-nums">
                          {r.score}
                        </td>
                        <td className="px-6 py-3 text-right font-mono text-slate-300 tabular-nums">
                          {(r.completionTimeMs / 1000).toFixed(2)}s
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Recent Games Table */}
        <section className="glass-panel rounded-2xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 px-6 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Recent Competition Rounds
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Launch, pause, monitor participants, or export round results.
              </p>
            </div>
            <Link
              to="/admin/games"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400 hover:text-indigo-300"
            >
              <span>Manage Games</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {!loading && (!data?.recentGames || data.recentGames.length === 0) ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">No competition rounds created yet.</p>
              <Link
                to="/admin/games/create"
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Create First Game Round
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800/80 text-xs text-slate-400">
                  <tr>
                    <th className="px-6 py-3 font-medium">Game Name</th>
                    <th className="px-4 py-3 font-medium">Code</th>
                    <th className="px-4 py-3 font-medium">Pieces</th>
                    <th className="px-4 py-3 font-medium">Timer</th>
                    <th className="px-4 py-3 font-medium">Players</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-6 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data?.recentGames.map((game) => (
                    <tr key={game.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-6 py-3.5 font-medium text-white">{game.title}</td>
                      <td className="px-4 py-3.5 font-mono text-indigo-300 font-semibold">
                        {game.gameCode}
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-slate-300">
                        {game.difficulty}
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-slate-300">
                        {game.durationSeconds}s
                      </td>
                      <td className="px-4 py-3.5 font-mono tabular-nums text-slate-300">
                        {game.participantCount ?? 0}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`text-xs font-medium capitalize ${
                            game.status === 'active'
                              ? 'text-emerald-400'
                              : game.status === 'paused'
                                ? 'text-amber-400'
                                : game.status === 'completed'
                                  ? 'text-indigo-300'
                                  : game.status === 'cancelled'
                                    ? 'text-rose-400'
                                    : 'text-sky-400'
                          }`}
                        >
                          {game.status}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <Link
                          to={`/admin/games/${game.id}`}
                          className="text-xs font-semibold text-indigo-400 hover:text-indigo-300"
                        >
                          Control Room
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Event Reset Utility */}
        <section className="glass-panel rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Reset Event Results
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Clears all participant sessions and leaderboard scores across all rounds while keeping
              uploaded puzzles intact.
            </p>
          </div>
          {!resetConfirm ? (
            <button
              type="button"
              onClick={() => setResetConfirm(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 shrink-0"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reset All Results</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setResetConfirm(false)}
                className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetAll}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {resetting ? 'Resetting...' : 'Confirm Reset'}
              </button>
            </div>
          )}
        </section>
      </div>
    </AdminLayout>
  );
}
