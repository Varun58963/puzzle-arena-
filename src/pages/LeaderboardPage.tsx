import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Download, Search, Trophy, Eye, X } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { api } from '../lib/api';
import { getSocket } from '../lib/socket';
import type { Game, Puzzle, Result } from '../types/arena';

interface GameSummary {
  id: string;
  title: string;
  gameCode: string;
  difficulty: number;
  durationSeconds: number;
  status: string;
  puzzleTitle: string;
  resultCount: number;
}

export function LeaderboardPage() {
  const { gameCode } = useParams<{ gameCode?: string }>();
  const navigate = useNavigate();

  const [games, setGames] = useState<GameSummary[]>([]);
  const [selectedCode, setSelectedCode] = useState((gameCode || '').toUpperCase());
  const [activeGame, setActiveGame] = useState<Game | null>(null);
  const [activePuzzle, setActivePuzzle] = useState<Puzzle | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [participantCount, setParticipantCount] = useState(0);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'rank' | 'time' | 'name'>('rank');
  const [selectedDetail, setSelectedDetail] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<{ games: GameSummary[] }>('/api/leaderboard')
      .then((res) => {
        setGames(res.games);
        if (!gameCode && res.games.length > 0) {
          const preferred =
            res.games.find((g) => g.resultCount > 0) || res.games[0];
          setSelectedCode(preferred.gameCode);
        } else if (res.games.length === 0) {
          setLoading(false);
        }
      })
      .catch(() => setLoading(false));
  }, [gameCode]);

  useEffect(() => {
    if (gameCode) {
      setSelectedCode(gameCode.toUpperCase());
    }
  }, [gameCode]);

  const loadBoard = useCallback(async () => {
    if (!selectedCode) return;
    try {
      const res = await api.get<{
        game: Game;
        puzzle: Puzzle | null;
        results: Result[];
        participantCount: number;
      }>(`/api/leaderboard/${selectedCode}`);
      setActiveGame(res.game);
      setActivePuzzle(res.puzzle);
      setResults(res.results);
      setParticipantCount(res.participantCount);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [selectedCode]);

  useEffect(() => {
    if (!selectedCode) return;
    setLoading(true);
    loadBoard();

    const socket = getSocket();
    socket.emit('join:leaderboard', { gameCode: selectedCode });

    const onUpdate = (payload: { results: Result[] }) => {
      setResults(payload.results);
    };
    socket.on('leaderboard:update', onUpdate);

    const poll = setInterval(loadBoard, 4000);
    return () => {
      socket.off('leaderboard:update', onUpdate);
      clearInterval(poll);
    };
  }, [selectedCode, loadBoard]);

  const displayedResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? results.filter(
          (r) =>
            r.participantName.toLowerCase().includes(q) ||
            r.participantCode.toLowerCase().includes(q)
        )
      : [...results];

    if (sortBy === 'time') {
      filtered.sort((a, b) => a.completionTimeMs - b.completionTimeMs);
    } else if (sortBy === 'name') {
      filtered.sort((a, b) => a.participantName.localeCompare(b.participantName));
    }
    return filtered;
  }, [results, search, sortBy]);

  return (
    <div className="min-h-screen bg-[#070B19] arena-grid-bg text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 mx-auto max-w-7xl w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-indigo-300">
              Live Standings · Higher Score & Faster Time Tie-Breaker
            </p>
            <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
              {activeGame ? activeGame.title : 'Competition Leaderboard'}
            </h1>
            {activeGame && (
              <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                Code {activeGame.gameCode} · {activeGame.difficulty} pieces ·{' '}
                {activeGame.durationSeconds}s · {participantCount} joined
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {games.length > 0 && (
              <select
                value={selectedCode}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedCode(next);
                  navigate(`/leaderboard/${next}`);
                }}
                className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-xs font-medium text-white focus:border-indigo-500 focus:outline-none"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.gameCode}>
                    {g.title} ({g.gameCode})
                  </option>
                ))}
              </select>
            )}

            {selectedCode && (
              <a
                href={`/api/leaderboard/${selectedCode}/export.csv`}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors"
              >
                <Download className="h-4 w-4" />
                <span>Export CSV</span>
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative max-w-xs w-64">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or participant ID..."
                className="w-full min-h-[42px] rounded-xl border border-slate-700/80 bg-slate-900/80 pl-10 pr-4 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl bg-slate-900/80 p-1 border border-slate-800">
              {[
                { id: 'rank' as const, label: 'Rank' },
                { id: 'time' as const, label: 'Fastest' },
                { id: 'name' as const, label: 'Name' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortBy(s.id)}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-medium ${
                    sortBy === s.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {activePuzzle && (
            <div className="flex items-center gap-3 text-xs text-slate-300">
              <img
                src={activePuzzle.imageUrl}
                alt={activePuzzle.title}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-lg object-contain bg-[#0E172E] border border-slate-800 p-1"
              />
              <span>{activePuzzle.title}</span>
            </div>
          )}
        </div>

        <section className="glass-panel rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-sm text-slate-400">
              Loading leaderboard...
            </div>
          ) : games.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-400">
              No competition rounds have been created yet.
            </div>
          ) : displayedResults.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Trophy className="h-8 w-8 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-300">No submitted results for this round yet.</p>
              <p className="text-xs text-slate-500">
                Standings update automatically as participants complete the puzzle or time expires.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800/80 text-xs text-slate-400">
                  <tr>
                    <th className="px-6 py-3.5 font-medium">Rank</th>
                    <th className="px-4 py-3.5 font-medium">Participant Name</th>
                    <th className="px-4 py-3.5 font-medium">Participant ID</th>
                    <th className="px-4 py-3.5 font-medium">Game Name</th>
                    <th className="px-4 py-3.5 font-medium text-right">Score</th>
                    <th className="px-4 py-3.5 font-medium text-right">Completion Time</th>
                    <th className="px-4 py-3.5 font-medium text-right">Status</th>
                    <th className="px-6 py-3.5 font-medium text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {displayedResults.map((row) => {
                    const rank = results.findIndex((r) => r.id === row.id) + 1;
                    return (
                      <tr key={row.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-6 py-3.5 font-mono font-bold tabular-nums">
                          <span
                            className={
                              rank === 1
                                ? 'text-amber-300'
                                : rank === 2
                                  ? 'text-slate-200'
                                  : rank === 3
                                    ? 'text-amber-600'
                                    : 'text-slate-400'
                            }
                          >
                            #{rank}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-semibold text-white">
                          {row.participantName}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-300">
                          {row.participantCode}
                        </td>
                        <td className="px-4 py-3.5 text-slate-300">
                          {row.gameTitle || activeGame?.title || 'Round'}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-indigo-300 tabular-nums">
                          {row.score}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-200 tabular-nums">
                          {(row.completionTimeMs / 1000).toFixed(2)}s
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <span
                            className={`text-xs font-medium capitalize ${
                              row.status === 'completed'
                                ? 'text-emerald-400'
                                : 'text-amber-400'
                            }`}
                          >
                            {row.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedDetail(row)}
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
      </main>

      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="glass-panel-strong w-full max-w-md rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  {selectedDetail.participantName}
                </h2>
                <p className="text-xs font-mono text-slate-400">
                  {selectedDetail.participantCode} · {activeGame?.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 divide-y divide-slate-800/70 text-sm">
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Score</span>
                <span className="font-mono font-bold text-white">{selectedDetail.score}</span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Completion Time</span>
                <span className="font-mono text-slate-200">
                  {(selectedDetail.completionTimeMs / 1000).toFixed(2)}s
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Pieces Placed</span>
                <span className="font-mono text-slate-200">
                  {selectedDetail.placedPieces} / {selectedDetail.totalPieces}
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Base + Speed Bonus</span>
                <span className="font-mono text-emerald-400">
                  +{selectedDetail.baseScore} / +{selectedDetail.timeBonus}
                </span>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <span className="text-slate-400">Penalty Deducted</span>
                <span className="font-mono text-rose-400">-{selectedDetail.penaltyDeducted}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
