import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Clock3, Trophy, ArrowRight } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { api, getParticipantToken } from '../lib/api';
import type { Game, Participant, Puzzle, Result } from '../types/arena';

interface ResultPageProps {
  mode?: 'success' | 'timeout' | 'auto';
}

export function ResultPage({ mode = 'auto' }: ResultPageProps) {
  const { gameCode = '' } = useParams<{ gameCode: string }>();
  const cleanCode = gameCode.toUpperCase();

  const [game, setGame] = useState<Game | null>(null);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [rank, setRank] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadResult = async () => {
      try {
        if (getParticipantToken(cleanCode)) {
          const stateRes = await api.get<{
            participant: Participant;
            game: Game;
            puzzle: Puzzle;
            result: Result | null;
          }>(`/api/play/state/${cleanCode}`, { participantGameCode: cleanCode });

          setParticipant(stateRes.participant);
          setGame(stateRes.game);
          setPuzzle(stateRes.puzzle);

          if (!stateRes.result) {
            const timeoutRes = await api.post<{ result: Result }>(
              '/api/play/timeout',
              {},
              { participantGameCode: cleanCode }
            );
            setResult(timeoutRes.result);
          } else {
            setResult(stateRes.result);
          }

          const lbRes = await api.get<{ results: Result[] }>(
            `/api/leaderboard/${cleanCode}`
          );
          const idx = lbRes.results.findIndex(
            (r) => r.participantId === stateRes.participant.id
          );
          if (idx !== -1) setRank(idx + 1);
        } else {
          setError('No local session found for this round. Check the live leaderboard instead.');
        }
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    };

    loadResult();
  }, [cleanCode]);

  const isCompleted =
    mode === 'success' ||
    result?.status === 'completed' ||
    (mode === 'auto' && result?.status === 'submitted');

  const durationMs = (game?.durationSeconds || 60) * 1000;
  const remainingMs = result
    ? Math.max(0, durationMs - result.completionTimeMs)
    : 0;
  const totalTimeSec = result ? result.totalTimeSeconds ?? result.completionTimeMs / 1000 : 0;
  const accuracyPct = result
    ? result.accuracyPercentage ??
      Math.round(((result.placedPieces || 0) / Math.max(1, result.totalPieces)) * 10000) / 100
    : 0;

  return (
    <div className="min-h-screen bg-[#070B19] arena-grid-bg text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="glass-panel-strong w-full max-w-lg rounded-2xl p-6 sm:p-8 shadow-2xl">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Validating your final score...
            </div>
          ) : error || !result ? (
            <div className="text-center space-y-5 py-4">
              <p className="text-sm text-slate-300">{error || 'Result unavailable.'}</p>
              <Link
                to={`/leaderboard/${cleanCode}`}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white"
              >
                <Trophy className="h-4 w-4" />
                <span>View Leaderboard</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    {isCompleted ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <Clock3 className="h-5 w-5 text-amber-400" />
                    )}
                    <span
                      className={`text-xs font-semibold uppercase tracking-wide ${
                        isCompleted ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {result.status === 'completed'
                        ? 'Puzzle Solved Successfully'
                        : result.status === 'submitted'
                          ? 'Attempt Submitted'
                          : 'Time Expired — Board Locked'}
                    </span>
                  </div>
                  <h1 className="mt-2 font-display text-2xl font-bold text-white">
                    {participant?.name}
                  </h1>
                  <p className="text-xs font-mono text-slate-400">
                    {participant?.participantCode} · {puzzle?.title || 'IT Emblem'} · Round {cleanCode}
                  </p>
                </div>

                {puzzle && (
                  <img
                    src={puzzle.imageUrl}
                    alt={puzzle.title}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 rounded-xl object-contain bg-[#0E172E] border border-slate-800 p-1.5 shrink-0"
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
                  <p className="text-xs text-slate-400">Accuracy</p>
                  <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums">
                    {Number.isInteger(accuracyPct) ? `${accuracyPct}%` : `${accuracyPct.toFixed(1)}%`}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
                  <p className="text-xs text-slate-400">Time Taken</p>
                  <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums">
                    {totalTimeSec.toFixed(1)}s
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
                  <p className="text-xs text-slate-400">Round Rank</p>
                  <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold text-indigo-300 tabular-nums">
                    {rank ? `#${rank}` : '—'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/50 divide-y divide-slate-800/70 text-sm">
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-400">Correct Elements</span>
                  <span className="font-mono text-white tabular-nums">
                    {result.correctElements ?? result.placedPieces} /{' '}
                    {result.totalElements ?? result.totalPieces}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-400">Exact Time Taken</span>
                  <span className="font-mono text-white tabular-nums">
                    {totalTimeSec.toFixed(2)}s
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-400">Remaining Time</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {(remainingMs / 1000).toFixed(2)}s
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-400">Points Score</span>
                  <span className="font-mono text-slate-200 tabular-nums">{result.score}</span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-400">Speed Bonus</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    +{result.timeBonus}
                  </span>
                </div>
                {game?.penaltyEnabled && (
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-slate-400">
                      Penalty ({result.incorrectPlacements} wrong drops)
                    </span>
                    <span className="font-mono text-rose-400 tabular-nums">
                      -{result.penaltyDeducted}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <Link
                  to={`/leaderboard/${cleanCode}`}
                  className="flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-semibold text-white hover:from-indigo-500 hover:to-violet-500"
                >
                  <Trophy className="h-4 w-4" />
                  <span>View Leaderboard</span>
                </Link>
                <Link
                  to="/join"
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 text-sm font-medium text-slate-200 hover:bg-slate-800"
                >
                  <span>Another Round</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
