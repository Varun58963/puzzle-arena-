import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RotateCcw, Eye, X } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { formatAccuracy, formatMmSs } from '../components/AdminScoreboardSection';
import { api, getAdminToken } from '../lib/api';
import type { Game, Result } from '../types/arena';

export function AdminResultsPage() {
  const [results, setResults] = useState<Result[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [gameFilter, setGameFilter] = useState('');
  const [sortBy, setSortBy] = useState<'accuracy' | 'time' | 'recent'>('accuracy');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Result | null>(null);
  const [resetting, setResetting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadResults = useCallback(async () => {
    try {
      const url = gameFilter
        ? `/api/admin/results?gameId=${encodeURIComponent(gameFilter)}`
        : '/api/admin/results';
      const res = await api.get<{ results: Result[]; games: Game[] }>(url, {
        adminAuth: true,
      });
      setResults(res.results);
      setGames(res.games);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [gameFilter]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const sorted = useMemo(() => {
    const copy = [...results];
    if (sortBy === 'time') {
      copy.sort((a, b) => a.completionTimeMs - b.completionTimeMs);
    } else if (sortBy === 'recent') {
      copy.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    } else {
      copy.sort((a, b) => {
        const bAcc = b.accuracyPercentage ?? 0;
        const aAcc = a.accuracyPercentage ?? 0;
        if (bAcc !== aAcc) return bAcc - aAcc;
        if (a.completionTimeMs !== b.completionTimeMs) return a.completionTimeMs - b.completionTimeMs;
        return a.submittedAt.localeCompare(b.submittedAt);
      });
    }
    return copy;
  }, [results, sortBy]);

  const handleReset = async () => {
    setResetting(true);
    try {
      if (gameFilter) {
        await api.post(`/api/games/${gameFilter}/reset`, {}, { adminAuth: true });
      } else {
        await api.post('/api/admin/reset-all-results', {}, { adminAuth: true });
      }
      await loadResults();
    } finally {
      setResetting(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const url = gameFilter
        ? `/api/admin/results/export.csv?gameId=${encodeURIComponent(gameFilter)}`
        : '/api/admin/results/export.csv';
      const token = getAdminToken();
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = 'puzzle-arena-all-results.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(dlUrl);
    } finally {
      setExporting(false);
    }
  };

  return (
    <AdminLayout
      title="Competition Results"
      breadcrumb="Puzzle Arena / Results"
      actions={
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={resetting}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{gameFilter ? 'Reset Round Queue' : 'Reset All Results'}</span>
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <select
            value={gameFilter}
            onChange={(e) => setGameFilter(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-xs text-white"
          >
            <option value="">All Games</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title} ({g.gameCode})
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-xl bg-slate-900/80 p-1 border border-slate-800">
            {[
              { id: 'accuracy' as const, label: 'Accuracy & Time' },
              { id: 'time' as const, label: 'Fastest Time' },
              { id: 'recent' as const, label: 'Most Recent' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium ${
                  sortBy === opt.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <section className="glass-panel rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-400">Loading results...</div>
          ) : sorted.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No results recorded yet for this selection.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800/80 text-xs text-slate-400">
                  <tr>
                    <th className="px-6 py-3 font-medium">Rank</th>
                    <th className="px-4 py-3 font-medium">Participant Name</th>
                    <th className="px-4 py-3 font-medium">Participant ID</th>
                    <th className="px-4 py-3 font-medium">Game Name</th>
                    <th className="px-4 py-3 font-medium text-right">Time Taken</th>
                    <th className="px-4 py-3 font-medium text-right">Accuracy</th>
                    <th className="px-4 py-3 font-medium text-right">Status</th>
                    <th className="px-6 py-3 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {sorted.map((row, index) => {
                    const sec = row.totalTimeSeconds ?? row.completionTimeMs / 1000;
                    const acc =
                      row.accuracyPercentage ??
                      Math.round(((row.placedPieces || 0) / Math.max(1, row.totalPieces)) * 10000) /
                        100;
                    return (
                      <tr key={row.id} className="hover:bg-slate-800/25">
                        <td className="px-6 py-3.5 font-mono font-bold tabular-nums text-slate-300">
                          #{row.rank ?? index + 1}
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-white">
                          {row.participantName}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-300">
                          {row.participantCode}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {row.gameTitle} ({row.gameCode})
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                          {formatMmSs(sec)} ({sec.toFixed(2)}s)
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-indigo-300 tabular-nums">
                          {formatAccuracy(acc)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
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
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelected(row)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-400 hover:text-indigo-300"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>View</span>
                          </button>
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

      {/* Participant Attempt Breakdown Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="glass-panel-strong w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  {selected.participantName}
                </h2>
                <p className="text-xs font-mono text-slate-400">
                  {selected.participantCode} · {selected.gameTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 divide-y divide-slate-800/70 text-sm">
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Accuracy</span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">
                  {formatAccuracy(
                    selected.accuracyPercentage ??
                      Math.round(
                        ((selected.placedPieces || 0) / Math.max(1, selected.totalPieces)) * 10000
                      ) / 100
                  )}
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Time Taken</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatMmSs(selected.totalTimeSeconds ?? selected.completionTimeMs / 1000)} (
                  {(selected.totalTimeSeconds ?? selected.completionTimeMs / 1000).toFixed(2)}s)
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Correct Elements</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {selected.correctElements ?? selected.placedPieces} /{' '}
                  {selected.totalElements ?? selected.totalPieces}
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Points Score</span>
                <span className="font-mono font-bold text-white tabular-nums">{selected.score}</span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">
                  Wrong-Drop Penalty ({selected.incorrectPlacements})
                </span>
                <span className="font-mono text-rose-400 tabular-nums">
                  -{selected.penaltyDeducted}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
