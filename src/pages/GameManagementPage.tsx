import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Play,
  Pause,
  Square,
  RotateCcw,
  Copy,
  Check,
  Download,
  Trophy,
  Trash2,
  ArrowLeft,
  PlusSquare,
  Ban,
  Send,
} from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { api, getAdminToken } from '../lib/api';
import { getSocket } from '../lib/socket';
import type {
  Game,
  GameSession,
  GameStatus,
  Participant,
  Puzzle,
  Result,
  TimingSnapshot,
} from '../types/arena';

function formatSeconds(ms: number): string {
  const totalSec = Math.ceil(Math.max(0, ms) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function GameManagementPage() {
  const { gameId } = useParams<{ gameId?: string }>();

  const [games, setGames] = useState<Game[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | GameStatus>('all');
  const [loadingList, setLoadingList] = useState(true);

  const [activeGame, setActiveGame] = useState<Game | null>(null);
  const [activePuzzle, setActivePuzzle] = useState<Puzzle | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [sessions, setSessions] = useState<GameSession[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [timing, setTiming] = useState<TimingSnapshot | null>(null);
  const [displayRemainingMs, setDisplayRemainingMs] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [controlError, setControlError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    try {
      const gRes = await api.get<{ games: Game[] }>('/api/games', { adminAuth: true });
      setGames(gRes.games);
    } catch {
      // ignore
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadControlRoom = useCallback(async () => {
    if (!gameId) return;
    try {
      const res = await api.get<{
        game: Game;
        puzzle: Puzzle | null;
        participants: Participant[];
        sessions: GameSession[];
        results: Result[];
        timing: TimingSnapshot;
      }>(`/api/games/${gameId}`, { adminAuth: true });
      setActiveGame(res.game);
      setActivePuzzle(res.puzzle);
      setParticipants(res.participants);
      setSessions(res.sessions);
      setResults(res.results);
      setTiming(res.timing);
      setDisplayRemainingMs(res.timing.remainingMs);
    } catch (err) {
      setControlError((err as Error).message);
    }
  }, [gameId]);

  useEffect(() => {
    if (!gameId) {
      loadList();
      const iv = setInterval(loadList, 4000);
      return () => clearInterval(iv);
    }

    loadControlRoom();
    const socket = getSocket();
    const token = getAdminToken();
    if (token) {
      socket.emit('join:admin', { gameId, token });
    }

    const onParticipants = (payload: {
      participants: Participant[];
      sessions: GameSession[];
      results: Result[];
    }) => {
      setParticipants(payload.participants);
      setSessions(payload.sessions);
      setResults(payload.results);
    };

    const onGameState = (payload: { game: Game; timing: TimingSnapshot }) => {
      if (payload.game.id === gameId) {
        setActiveGame(payload.game);
        setTiming(payload.timing);
        setDisplayRemainingMs(payload.timing.remainingMs);
      }
    };

    socket.on('admin:participants', onParticipants);
    socket.on('game:state', onGameState);

    const poll = setInterval(loadControlRoom, 3000);
    return () => {
      socket.off('admin:participants', onParticipants);
      socket.off('game:state', onGameState);
      clearInterval(poll);
    };
  }, [gameId, loadList, loadControlRoom]);

  useEffect(() => {
    if (!activeGame || !timing) return;
    if (activeGame.status !== 'active') {
      setDisplayRemainingMs(timing.remainingMs);
      return;
    }

    const syncedAt = Date.now();
    const baseRemaining = timing.remainingMs;
    const iv = setInterval(() => {
      const next = Math.max(0, baseRemaining - (Date.now() - syncedAt));
      setDisplayRemainingMs(next);
    }, 200);
    return () => clearInterval(iv);
  }, [activeGame, timing]);

  const runControlAction = async (
    action: 'publish' | 'start' | 'pause' | 'resume' | 'end' | 'cancel' | 'reset'
  ) => {
    if (!activeGame) return;
    setActionBusy(true);
    setControlError(null);
    try {
      await api.post(`/api/games/${activeGame.id}/${action}`, {}, { adminAuth: true });
      await loadControlRoom();
    } catch (err) {
      setControlError((err as Error).message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteGame = async (id: string) => {
    try {
      await api.delete(`/api/games/${id}`, { adminAuth: true });
      setGames((prev) => prev.filter((g) => g.id !== id));
    } catch {
      // ignore
    }
  };

  const copyJoinUrl = () => {
    if (!activeGame) return;
    const url = `${window.location.origin}/join/${activeGame.gameCode}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    });
  };

  // ---------------- CONTROL ROOM VIEW ----------------
  if (gameId) {
    const sessionByParticipant = new Map(sessions.map((s) => [s.participantId, s]));
    const resultByParticipant = new Map(results.map((r) => [r.participantId, r]));

    const joinedCount = participants.length;
    const playingCount = sessions.filter((s) => s.status === 'playing').length;
    const completedCount = sessions.filter((s) => s.status === 'completed').length;
    const timedOutCount = sessions.filter(
      (s) => s.status === 'timed_out' || s.status === 'ended'
    ).length;

    return (
      <AdminLayout
        title={activeGame?.title || 'Game Control Room'}
        breadcrumb={`Puzzle Arena / Manage Games / ${activeGame?.gameCode || ''}`}
        actions={
          <Link
            to="/admin/games"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Manage Games</span>
          </Link>
        }
      >
        {controlError && (
          <div className="mb-6 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {controlError}
          </div>
        )}

        {!activeGame ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-400">
            Loading game control room...
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Game Code & Shareable Link */}
              <div className="lg:col-span-5 glass-panel rounded-2xl p-6 flex items-center gap-5">
                {activePuzzle && (
                  <img
                    src={activePuzzle.imageUrl}
                    alt={activePuzzle.title}
                    referrerPolicy="no-referrer"
                    className="h-24 w-24 rounded-xl object-contain bg-[#0E172E] border border-slate-800 p-2 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-400">Shareable Game Code</p>
                  <div className="mt-1 flex items-center gap-3">
                    <span className="font-mono text-3xl font-bold tracking-widest text-indigo-300">
                      {activeGame.gameCode}
                    </span>
                    <button
                      type="button"
                      onClick={copyJoinUrl}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy Link</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    {activeGame.difficulty} pieces · {activeGame.durationSeconds}s · Base{' '}
                    {activeGame.scoringSettings?.baseScore ?? 1000}
                    {activeGame.penaltyEnabled
                      ? ` · -${activeGame.penaltyPoints} pts penalty`
                      : ''}
                  </p>
                </div>
              </div>

              {/* Timer & Controls */}
              <div className="lg:col-span-7 glass-panel rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div>
                  <p className="text-xs text-slate-400">
                    Game State ·{' '}
                    <span className="capitalize font-semibold text-white">{activeGame.status}</span>
                  </p>
                  <p
                    className={`mt-1 font-mono text-4xl font-bold tabular-nums ${
                      activeGame.status === 'active' && displayRemainingMs <= 10000
                        ? 'text-rose-400'
                        : activeGame.status === 'paused'
                          ? 'text-amber-300'
                          : 'text-white'
                    }`}
                  >
                    {formatSeconds(displayRemainingMs)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeGame.status === 'draft' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => runControlAction('publish')}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      <span>Open Lobby</span>
                    </button>
                  )}

                  {(activeGame.status === 'waiting' || activeGame.status === 'draft') && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => runControlAction('start')}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Play className="h-4 w-4" />
                      <span>Start Game</span>
                    </button>
                  )}

                  {activeGame.status === 'active' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => runControlAction('pause')}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                    >
                      <Pause className="h-4 w-4" />
                      <span>Pause</span>
                    </button>
                  )}

                  {activeGame.status === 'paused' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => runControlAction('resume')}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Play className="h-4 w-4" />
                      <span>Resume</span>
                    </button>
                  )}

                  {(activeGame.status === 'active' || activeGame.status === 'paused') && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => runControlAction('end')}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                    >
                      <Square className="h-4 w-4" />
                      <span>End Game</span>
                    </button>
                  )}

                  {(activeGame.status === 'draft' || activeGame.status === 'waiting') && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => runControlAction('cancel')}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => runControlAction('reset')}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Participant Status Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-xs text-slate-400">Joined</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {joinedCount}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-xs text-slate-400">Playing</p>
                <p className="mt-1 font-mono text-2xl font-bold text-indigo-400 tabular-nums">
                  {playingCount}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-xs text-slate-400">Completed</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {completedCount}
                </p>
              </div>
              <div className="glass-panel rounded-2xl p-4">
                <p className="text-xs text-slate-400">Timed Out / Ended</p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">
                  {timedOutCount}
                </p>
              </div>
            </div>

            {/* Live Participants Table */}
            <section className="glass-panel rounded-2xl overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 px-6 py-4">
                <h2 className="font-display text-base font-semibold text-white">
                  Live Participant Progress
                </h2>
                <div className="flex items-center gap-2.5">
                  <Link
                    to={`/leaderboard/${activeGame.gameCode}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    <Trophy className="h-3.5 w-3.5 text-amber-400" />
                    <span>Leaderboard</span>
                  </Link>
                  <a
                    href={`/api/leaderboard/${activeGame.gameCode}/export.csv`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600/20 border border-indigo-500/30 px-3.5 py-2 text-xs font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export CSV</span>
                  </a>
                </div>
              </div>

              {participants.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  Waiting for participants to join with code{' '}
                  <span className="font-mono font-bold text-indigo-300">
                    {activeGame.gameCode}
                  </span>
                  .
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-800/80 text-xs text-slate-400">
                      <tr>
                        <th className="px-6 py-3 font-medium">Participant</th>
                        <th className="px-4 py-3 font-medium">ID</th>
                        <th className="px-4 py-3 font-medium">Progress</th>
                        <th className="px-4 py-3 font-medium">Mistakes</th>
                        <th className="px-4 py-3 font-medium">Score</th>
                        <th className="px-6 py-3 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {participants.map((p) => {
                        const sess = sessionByParticipant.get(p.id);
                        const res = resultByParticipant.get(p.id);
                        const placed = sess?.placedPieces ?? 0;
                        const total = sess?.totalPieces ?? activeGame.difficulty;
                        const pct = Math.round((placed / Math.max(1, total)) * 100);
                        return (
                          <tr key={p.id} className="hover:bg-slate-800/25">
                            <td className="px-6 py-3.5 font-medium text-white">{p.name}</td>
                            <td className="px-4 py-3.5 font-mono text-slate-300">
                              {p.participantCode}
                            </td>
                            <td className="px-4 py-3.5 min-w-[160px]">
                              <div className="flex items-center gap-2.5">
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                                  <div
                                    className="h-full bg-indigo-500 transition-all duration-200"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="font-mono text-xs tabular-nums text-slate-300">
                                  {placed}/{total}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-mono tabular-nums text-slate-300">
                              {sess?.incorrectPlacements ?? 0}
                            </td>
                            <td className="px-4 py-3.5 font-mono tabular-nums font-semibold text-white">
                              {res ? res.score : '—'}
                            </td>
                            <td className="px-6 py-3.5 text-right">
                              <span
                                className={`text-xs font-medium capitalize ${
                                  sess?.status === 'completed'
                                    ? 'text-emerald-400'
                                    : sess?.status === 'playing'
                                      ? 'text-indigo-300'
                                      : sess?.status === 'timed_out' || sess?.status === 'ended'
                                        ? 'text-amber-400'
                                        : 'text-slate-400'
                                }`}
                              >
                                {sess?.status?.replace('_', ' ') || 'waiting'}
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
        )}
      </AdminLayout>
    );
  }

  // ---------------- MANAGE GAMES LIST VIEW ----------------
  const filteredGames =
    statusFilter === 'all' ? games : games.filter((g) => g.status === statusFilter);

  const filterOptions: ('all' | GameStatus)[] = [
    'all',
    'draft',
    'waiting',
    'active',
    'paused',
    'completed',
    'cancelled',
  ];

  return (
    <AdminLayout
      title="Manage Games"
      breadcrumb="Puzzle Arena / Games"
      actions={
        <Link
          to="/admin/games/create"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap"
        >
          <PlusSquare className="h-4 w-4" />
          <span>Create Game</span>
        </Link>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-900/80 p-1 border border-slate-800 w-fit">
          {filterOptions.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-medium capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {loadingList ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-400">
            Loading games...
          </div>
        ) : filteredGames.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-slate-300">No games match this filter.</p>
            <Link
              to="/admin/games/create"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Create Competition Game
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredGames.map((g) => (
              <div
                key={g.id}
                className="glass-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {g.puzzle && (
                    <img
                      src={g.puzzle.imageUrl}
                      alt={g.puzzle.title}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-xl object-contain bg-[#0E172E] border border-slate-800 p-1.5 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-semibold text-white truncate">{g.title}</h3>
                      <span className="font-mono text-xs font-bold text-indigo-300">
                        {g.gameCode}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400 font-mono tabular-nums">
                      {g.difficulty} pcs · {g.durationSeconds}s · {g.participantCount ?? 0} players ·{' '}
                      <span className="capitalize text-slate-200">{g.status}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to={`/admin/games/${g.id}`}
                    className="min-h-[40px] inline-flex items-center justify-center rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    Control Room
                  </Link>
                  <Link
                    to={`/leaderboard/${g.gameCode}`}
                    className="min-h-[40px] inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    Standings
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDeleteGame(g.id)}
                    aria-label={`Delete ${g.title}`}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-700/80 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
