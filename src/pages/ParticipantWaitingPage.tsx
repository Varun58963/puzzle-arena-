import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Clock, Layers, UserCheck, WifiOff } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { api, getParticipantToken } from '../lib/api';
import { getSocket } from '../lib/socket';
import type { Game, Participant, Puzzle, Result, TimingSnapshot } from '../types/arena';

export function ParticipantWaitingPage() {
  const { gameCode = '' } = useParams<{ gameCode: string }>();
  const navigate = useNavigate();
  const cleanCode = gameCode.toUpperCase();

  const [game, setGame] = useState<Game | null>(null);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const syncState = useCallback(async () => {
    if (!getParticipantToken(cleanCode)) {
      navigate(`/join/${cleanCode}`, { replace: true });
      return;
    }

    try {
      const res = await api.get<{
        participant: Participant;
        game: Game;
        puzzle: Puzzle;
        result: Result | null;
      }>(`/api/play/state/${cleanCode}`, { participantGameCode: cleanCode });

      setParticipant(res.participant);
      setGame(res.game);
      setPuzzle(res.puzzle);
      setIsOffline(false);

      if (res.result?.status === 'completed') {
        navigate(`/play/${cleanCode}/success`, { replace: true });
      } else if (res.result || res.game.status === 'completed' || res.game.status === 'cancelled') {
        navigate(`/play/${cleanCode}/timeout`, { replace: true });
      } else if (res.game.status === 'active' || res.game.status === 'paused') {
        navigate(`/play/${cleanCode}`, { replace: true });
      }
    } catch (err) {
      if (!navigator.onLine) {
        setIsOffline(true);
      } else {
        setError((err as Error).message);
      }
    }
  }, [cleanCode, navigate]);

  useEffect(() => {
    syncState();

    const socket = getSocket();
    socket.emit('join:game', { gameCode: cleanCode });

    const onGameState = (payload: { game: Game; timing: TimingSnapshot }) => {
      if (payload.game.gameCode !== cleanCode) return;
      setGame(payload.game);
      if (payload.game.status === 'active' || payload.game.status === 'paused') {
        navigate(`/play/${cleanCode}`, { replace: true });
      } else if (payload.game.status === 'completed' || payload.game.status === 'cancelled') {
        navigate(`/play/${cleanCode}/timeout`, { replace: true });
      }
    };

    socket.on('game:state', onGameState);
    const poll = setInterval(syncState, 2000);

    return () => {
      socket.off('game:state', onGameState);
      clearInterval(poll);
    };
  }, [cleanCode, navigate, syncState]);

  return (
    <div className="min-h-screen bg-[#070B19] arena-grid-bg text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="glass-panel-strong w-full max-w-md rounded-2xl p-6 sm:p-8 text-center space-y-6">
          {isOffline && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Connection lost — Waiting to reconnect to organizer server.</span>
            </div>
          )}

          {error ? (
            <div className="space-y-4">
              <p className="text-sm text-rose-300">{error}</p>
              <button
                type="button"
                onClick={() => navigate(`/join/${cleanCode}`)}
                className="min-h-[44px] rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white"
              >
                Rejoin Round
              </button>
            </div>
          ) : (
            <>
              <div>
                <p className="font-mono text-xs font-semibold tracking-widest text-indigo-300">
                  ROUND {cleanCode}
                </p>
                <h1 className="mt-2 font-display text-2xl font-bold text-white">
                  {game?.title || 'Waiting Room'}
                </h1>
                <p className="mt-2 text-sm text-slate-300">
                  Stay on this screen. Your puzzle opens automatically when the organizer starts
                  the clock.
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-left space-y-2.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-400">
                    <UserCheck className="h-4 w-4 text-indigo-400" />
                    <span>Competitor</span>
                  </span>
                  <span className="font-medium text-white">
                    {participant ? `${participant.name} (${participant.participantCode})` : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-400">
                    <Layers className="h-4 w-4 text-violet-400" />
                    <span>Difficulty</span>
                  </span>
                  <span className="font-mono text-white">
                    {game ? `${game.difficulty} pieces` : '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-400">
                    <Clock className="h-4 w-4 text-sky-400" />
                    <span>Time Limit</span>
                  </span>
                  <span className="font-mono text-white">
                    {game ? `${game.durationSeconds} seconds` : '—'}
                  </span>
                </div>
              </div>

              {puzzle && (
                <p className="text-xs text-slate-400">
                  Challenge category: <span className="text-slate-200">{puzzle.category}</span>
                </p>
              )}

              <div className="pt-1">
                <p className="text-xs font-medium text-indigo-300">
                  Waiting for organizer to start...
                </p>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
