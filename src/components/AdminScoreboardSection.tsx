import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Search, Trophy, ShieldCheck } from 'lucide-react';
import { api, getAdminToken } from '../lib/api';
import { getSocket } from '../lib/socket';
import type { Game, ScoreboardEntry } from '../types/arena';

export function formatMmSs(totalSeconds: number): string {
  const rounded = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatAccuracy(pct: number): string {
  const clean = Math.round(pct * 100) / 100;
  return Number.isInteger(clean) ? `${clean}%` : `${clean.toFixed(1)}%`;
}

interface AdminScoreboardSectionProps {
  compact?: boolean;
}

export function AdminScoreboardSection({ compact = false }: AdminScoreboardSectionProps) {
  const [entries, setEntries] = useState<ScoreboardEntry[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [gameFilter, setGameFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadScoreboard = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (gameFilter) params.set('gameId', gameFilter);
      if (statusFilter) params.set('status', statusFilter);
      const qs = params.toString();
      const url = qs ? `/api/admin/scoreboard?${qs}` : '/api/admin/scoreboard';
      const res = await api.get<{ entries: ScoreboardEntry[]; games: Game[] }>(url, {
        adminAuth: true,
      });
      setEntries(res.entries);
      setGames(res.games);
    } catch {
      // handled gracefully by AdminLayout auth check
    } finally {
      setLoading(false);
    }
  }, [gameFilter, statusFilter]);

  useEffect(() => {
    loadScoreboard();

    const socket = getSocket();
    const token = getAdminToken();
    if (token) {
      socket.emit('join:admin-scoreboard', { token });
    }

    const onScoreboardUpdate = () => {
      void loadScoreboard();
    };
    const onConnect = () => {
      const latestToken = getAdminToken();
      if (latestToken) {
        socket.emit('join:admin-scoreboard', { token: latestToken });
      }
    };

    socket.on('admin:scoreboard:update', onScoreboardUpdate);
    socket.on('connect', onConnect);
    const poll = setInterval(loadScoreboard, 4000);

    return () => {
      socket.off('admin:scoreboard:update', onScoreboardUpdate);
      socket.off('connect', onConnect);
      clearInterval(poll);
    };
  }, [loadScoreboard]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base = q
      ? entries.filter(
          (e) =>
            e.participantName.toLowerCase().includes(q) ||
            e.participantCode.toLowerCase().includes(q) ||
            e.gameTitle.toLowerCase().includes(q) ||
            e.puzzleTitle.toLowerCase().includes(q)
        )
      : entries;
    return compact ? base.slice(0, 15) : base;
  }, [compact, entries, search]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (gameFilter) params.set('gameId', gameFilter);
      if (statusFilter) params.set('status', statusFilter);
      const qs = params.toString();
      const url = qs
        ? `/api/admin/scoreboard/export.csv?${qs}`
        : '/api/admin/scoreboard/export.csv';
      const token = getAdminToken();
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = 'puzzle-arena-scoreboard.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="glass-panel rounded-2xl overflow-hidden">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/80 px-6 py-4">
        <div>
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Admin Scoreboard
            </h2>
            <span className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
              <ShieldCheck className="h-3 w-3" />
              <span>Admin Only</span>
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Ranked by highest accuracy first, then lowest completion time. Updates automatically as
            participants finish.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter participant..."
              className="min-h-[38px] w-44 rounded-xl border border-slate-700/80 bg-slate-900/90 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={gameFilter}
            onChange={(e) => setGameFilter(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Rounds</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title} ({g.gameCode})
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="submitted">Submitted</option>
            <option value="timed_out">Timed Out</option>
          </select>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-10 text-center text-sm text-slate-400">Loading admin scoreboard...</div>
      ) : filteredEntries.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-400">
          No completed or submitted attempts recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800/80 text-xs text-slate-400">
              <tr>
                <th className="px-6 py-3 font-medium">Rank</th>
                <th className="px-4 py-3 font-medium">Participant Name</th>
                <th className="px-4 py-3 font-medium">Round / Puzzle</th>
                <th className="px-4 py-3 font-medium text-right">Time Taken</th>
                <th className="px-4 py-3 font-medium text-right">Accuracy</th>
                <th className="px-6 py-3 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredEntries.map((row) => (
                <tr key={row.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="px-6 py-3.5 font-mono font-bold tabular-nums">
                    <span
                      className={
                        row.rank === 1
                          ? 'text-amber-300'
                          : row.rank === 2
                            ? 'text-slate-200'
                            : row.rank === 3
                              ? 'text-amber-600'
                              : 'text-slate-400'
                      }
                    >
                      #{row.rank}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="font-semibold text-white">{row.participantName}</p>
                    <p className="text-[11px] font-mono text-slate-400">{row.participantCode}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-slate-200 text-xs font-medium">{row.gameTitle}</p>
                    <p className="text-[11px] text-slate-400">
                      {row.puzzleTitle} · {row.correctElements}/{row.totalElements} pcs
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                    <p className="font-semibold text-white">
                      {formatMmSs(row.totalTimeSeconds)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {row.totalTimeSeconds.toFixed(2)}s
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums">
                    <span
                      className={
                        row.accuracyPercentage >= 100
                          ? 'text-emerald-400'
                          : row.accuracyPercentage >= 75
                            ? 'text-indigo-300'
                            : 'text-amber-300'
                      }
                    >
                      {formatAccuracy(row.accuracyPercentage)}
                    </span>
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <span
                      className={`text-xs font-medium capitalize ${
                        row.status === 'completed'
                          ? 'text-emerald-400'
                          : row.status === 'submitted'
                            ? 'text-sky-300'
                            : 'text-amber-400'
                      }`}
                    >
                      {row.status.replace('_', ' ')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
