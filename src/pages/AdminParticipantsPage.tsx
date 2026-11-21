import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { api } from '../lib/api';
import type { Game } from '../types/arena';

interface ParticipantRow {
  id: string;
  gameId: string;
  name: string;
  participantCode: string;
  gameTitle: string;
  gameCode: string;
  placedPieces: number;
  totalPieces: number;
  incorrectPlacements: number;
  sessionStatus: string;
  score: number | null;
  completionTimeMs: number | null;
  joinedAt: string;
}

export function AdminParticipantsPage() {
  const [rows, setRows] = useState<ParticipantRow[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [gameFilter, setGameFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadParticipants = useCallback(async () => {
    try {
      const url = gameFilter
        ? `/api/admin/participants?gameId=${encodeURIComponent(gameFilter)}`
        : '/api/admin/participants';
      const res = await api.get<{ participants: ParticipantRow[]; games: Game[] }>(url, {
        adminAuth: true,
      });
      setRows(res.participants);
      setGames(res.games);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [gameFilter]);

  useEffect(() => {
    loadParticipants();
    const iv = setInterval(loadParticipants, 4000);
    return () => clearInterval(iv);
  }, [loadParticipants]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== 'all' && r.sessionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.participantCode.toLowerCase().includes(q) ||
        r.gameCode.toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, search]);

  return (
    <AdminLayout title="Participants" breadcrumb="Puzzle Arena / Participants">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, or code..."
                className="w-full min-h-[42px] rounded-xl border border-slate-700/80 bg-slate-900/80 pl-10 pr-4 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <select
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-900/90 px-3 text-xs text-white"
            >
              <option value="">All Games</option>
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} ({g.gameCode})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-900/80 p-1 border border-slate-800">
            {['all', 'waiting', 'playing', 'completed', 'timed_out'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium capitalize ${
                  statusFilter === st ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <section className="glass-panel rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">Loading participants...</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No participants found matching your filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800/80 text-xs text-slate-400">
                  <tr>
                    <th className="px-6 py-3 font-medium">Participant</th>
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Game</th>
                    <th className="px-4 py-3 font-medium">Progress</th>
                    <th className="px-4 py-3 font-medium text-right">Score</th>
                    <th className="px-6 py-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filtered.map((r) => {
                    const pct = Math.round((r.placedPieces / Math.max(1, r.totalPieces)) * 100);
                    return (
                      <tr key={r.id} className="hover:bg-slate-800/25">
                        <td className="px-6 py-3.5 font-medium text-white">{r.name}</td>
                        <td className="px-4 py-3.5 font-mono text-slate-300">{r.participantCode}</td>
                        <td className="px-4 py-3.5">
                          <Link
                            to={`/admin/games/${r.gameId}`}
                            className="text-xs font-medium text-indigo-300 hover:underline"
                          >
                            {r.gameTitle} ({r.gameCode})
                          </Link>
                        </td>
                        <td className="px-4 py-3.5 min-w-[150px]">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                              <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="font-mono text-xs tabular-nums text-slate-300">
                              {r.placedPieces}/{r.totalPieces}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-white tabular-nums">
                          {r.score ?? '—'}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <span
                            className={`text-xs font-medium capitalize ${
                              r.sessionStatus === 'completed'
                                ? 'text-emerald-400'
                                : r.sessionStatus === 'playing'
                                  ? 'text-indigo-300'
                                  : r.sessionStatus === 'timed_out'
                                    ? 'text-amber-400'
                                    : 'text-slate-400'
                            }`}
                          >
                            {r.sessionStatus.replace('_', ' ')}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AdminLayout>
  );
}
