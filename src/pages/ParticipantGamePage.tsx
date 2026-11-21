import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, Eye, EyeOff, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { JigsawCanvas } from '../components/JigsawCanvas';
import { api, getParticipantToken } from '../lib/api';
import { getSocket } from '../lib/socket';
import { soundFx } from '../lib/sound';
import type {
  Game,
  GameSession,
  Participant,
  Puzzle,
  Result,
  SessionTimingSnapshot,
  TimingSnapshot,
} from '../types/arena';

function formatTimer(ms: number): string {
  const totalSec = Math.ceil(Math.max(0, ms) / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function hashStringToNumber(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function ParticipantGamePage() {
  const { gameCode = '' } = useParams<{ gameCode: string }>();
  const navigate = useNavigate();
  const cleanCode = gameCode.toUpperCase();

  const [game, setGame] = useState<Game | null>(null);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [participant, setParticipant] = useState<Participant | null>(null);
  const [session, setSession] = useState<GameSession | null>(null);
  const [timing, setTiming] = useState<TimingSnapshot | null>(null);
  const [sessionTiming, setSessionTiming] = useState<SessionTimingSnapshot | null>(null);
  const [displayMs, setDisplayMs] = useState<number>(0);
  const [displayElapsedMs, setDisplayElapsedMs] = useState<number>(0);

  const [placedCount, setPlacedCount] = useState(0);
  const [incorrectCount, setIncorrectCount] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [muted, setMuted] = useState(soundFx.muted);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [pendingSync, setPendingSync] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timeoutSentRef = useRef(false);
  const completedSentRef = useRef(false);
  const latestProgressRef = useRef({ placed: 0, incorrect: 0 });
  const pendingActionRef = useRef<'complete' | 'submit' | 'timeout' | null>(null);

  const flushPendingSync = useCallback(async () => {
    try {
      const token = getParticipantToken(cleanCode);
      if (!token) return;

      await api.post(
        '/api/play/progress',
        {
          placedPieces: latestProgressRef.current.placed,
          incorrectPlacements: latestProgressRef.current.incorrect,
        },
        { participantGameCode: cleanCode }
      );

      if (pendingActionRef.current === 'complete') {
        await api.post(
          '/api/play/complete',
          {
            placedPieces: game?.difficulty ?? latestProgressRef.current.placed,
            incorrectPlacements: latestProgressRef.current.incorrect,
          },
          { participantGameCode: cleanCode }
        );
        pendingActionRef.current = null;
        setPendingSync(false);
        navigate(`/play/${cleanCode}/success`, { replace: true });
      } else if (pendingActionRef.current === 'submit') {
        await api.post(
          '/api/play/submit',
          {
            placedPieces: latestProgressRef.current.placed,
            incorrectPlacements: latestProgressRef.current.incorrect,
          },
          { participantGameCode: cleanCode }
        );
        pendingActionRef.current = null;
        setPendingSync(false);
        navigate(`/play/${cleanCode}/result`, { replace: true });
      } else if (pendingActionRef.current === 'timeout') {
        await api.post(
          '/api/play/timeout',
          {
            placedPieces: latestProgressRef.current.placed,
            incorrectPlacements: latestProgressRef.current.incorrect,
          },
          { participantGameCode: cleanCode }
        );
        pendingActionRef.current = null;
        setPendingSync(false);
        navigate(`/play/${cleanCode}/timeout`, { replace: true });
      } else {
        setPendingSync(false);
      }
      setIsOffline(false);
    } catch {
      // keep queued until next connectivity check
    }
  }, [cleanCode, game?.difficulty, navigate]);

  useEffect(() => {
    const onOnline = () => {
      setIsOffline(false);
      void flushPendingSync();
    };
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushPendingSync]);

  const syncState = useCallback(async () => {
    const token = getParticipantToken(cleanCode);
    if (!token) {
      navigate(`/join/${cleanCode}`, { replace: true });
      return;
    }

    try {
      const res = await api.get<{
        participant: Participant;
        game: Game;
        puzzle: Puzzle;
        session: GameSession;
        result: Result | null;
        timing: TimingSnapshot;
        sessionTiming?: SessionTimingSnapshot;
      }>(`/api/play/state/${cleanCode}`, { participantGameCode: cleanCode });

      setParticipant(res.participant);
      setGame(res.game);
      setPuzzle(res.puzzle);
      setSession(res.session);
      setTiming(res.timing);
      setDisplayMs(res.timing.remainingMs);
      if (res.sessionTiming) {
        setSessionTiming(res.sessionTiming);
        setDisplayElapsedMs(res.sessionTiming.elapsedMs);
      }
      setIsOffline(false);

      if (pendingActionRef.current) {
        void flushPendingSync();
        return;
      }

      if (res.result?.status === 'completed' || res.session.status === 'completed') {
        navigate(`/play/${cleanCode}/success`, { replace: true });
      } else if (
        res.result ||
        res.session.status === 'timed_out' ||
        res.session.status === 'ended' ||
        res.game.status === 'completed' ||
        res.game.status === 'cancelled'
      ) {
        navigate(`/play/${cleanCode}/timeout`, { replace: true });
      } else if (res.game.status === 'waiting' || res.game.status === 'draft') {
        navigate(`/play/${cleanCode}/waiting`, { replace: true });
      }
    } catch (err) {
      if (!navigator.onLine) {
        setIsOffline(true);
      } else {
        setError((err as Error).message);
      }
    }
  }, [cleanCode, flushPendingSync, navigate]);

  useEffect(() => {
    syncState();

    const socket = getSocket();
    socket.emit('join:game', { gameCode: cleanCode });

    const onDisconnect = () => setIsOffline(true);
    const onConnect = () => {
      setIsOffline(false);
      socket.emit('join:game', { gameCode: cleanCode });
      void flushPendingSync();
    };

    const onGameState = (payload: { game: Game; timing: TimingSnapshot }) => {
      if (payload.game.gameCode !== cleanCode) return;
      setGame(payload.game);
      setTiming(payload.timing);
      setDisplayMs(payload.timing.remainingMs);

      if (
        (payload.game.status === 'completed' || payload.game.status === 'cancelled') &&
        !completedSentRef.current
      ) {
        navigate(`/play/${cleanCode}/timeout`, { replace: true });
      } else if (payload.game.status === 'waiting') {
        navigate(`/play/${cleanCode}/waiting`, { replace: true });
      }
    };

    socket.on('disconnect', onDisconnect);
    socket.on('connect', onConnect);
    socket.on('game:state', onGameState);
    const poll = setInterval(syncState, 3500);

    return () => {
      socket.off('disconnect', onDisconnect);
      socket.off('connect', onConnect);
      socket.off('game:state', onGameState);
      clearInterval(poll);
    };
  }, [cleanCode, flushPendingSync, navigate, syncState]);

  // Smooth countdown + elapsed time trackers with automatic timeout trigger
  useEffect(() => {
    if (!game || !timing) return;
    if (game.status !== 'active') {
      setDisplayMs(timing.remainingMs);
      if (sessionTiming) setDisplayElapsedMs(sessionTiming.elapsedMs);
      return;
    }

    const syncedAt = Date.now();
    const initialRemaining = timing.remainingMs;
    const initialElapsed = sessionTiming ? sessionTiming.elapsedMs : timing.elapsedMs;

    const iv = setInterval(() => {
      const delta = Date.now() - syncedAt;
      const next = Math.max(0, initialRemaining - delta);
      setDisplayMs(next);
      setDisplayElapsedMs(initialElapsed + delta);

      if (next <= 0 && !timeoutSentRef.current && !completedSentRef.current) {
        timeoutSentRef.current = true;
        api
          .post(
            '/api/play/timeout',
            {
              placedPieces: latestProgressRef.current.placed,
              incorrectPlacements: latestProgressRef.current.incorrect,
            },
            { participantGameCode: cleanCode }
          )
          .then(() => navigate(`/play/${cleanCode}/timeout`, { replace: true }))
          .catch(() => {
            pendingActionRef.current = 'timeout';
            setPendingSync(true);
            setIsOffline(true);
          });
      }
    }, 150);

    return () => clearInterval(iv);
  }, [game, timing, sessionTiming, cleanCode, navigate]);

  const handlePieceLocked = useCallback(
    (placed: number, _total: number) => {
      setPlacedCount(placed);
      latestProgressRef.current.placed = placed;

      const token = getParticipantToken(cleanCode);
      if (token) {
        getSocket().emit('play:progress', {
          token,
          placedPieces: placed,
          incorrectPlacements: latestProgressRef.current.incorrect,
        });
      }
      api
        .post(
          '/api/play/progress',
          {
            placedPieces: placed,
            incorrectPlacements: latestProgressRef.current.incorrect,
          },
          { participantGameCode: cleanCode }
        )
        .catch(() => {
          setPendingSync(true);
        });
    },
    [cleanCode]
  );

  const handleIncorrectDrop = useCallback(
    (count: number) => {
      setIncorrectCount(count);
      latestProgressRef.current.incorrect = count;

      const token = getParticipantToken(cleanCode);
      if (token) {
        getSocket().emit('play:progress', {
          token,
          placedPieces: latestProgressRef.current.placed,
          incorrectPlacements: count,
        });
      }
      api
        .post(
          '/api/play/progress',
          {
            placedPieces: latestProgressRef.current.placed,
            incorrectPlacements: count,
          },
          { participantGameCode: cleanCode }
        )
        .catch(() => {
          setPendingSync(true);
        });
    },
    [cleanCode]
  );

  const handleComplete = useCallback(async () => {
    if (completedSentRef.current) return;
    completedSentRef.current = true;

    try {
      await api.post(
        '/api/play/complete',
        {
          placedPieces: game?.difficulty ?? latestProgressRef.current.placed,
          incorrectPlacements: latestProgressRef.current.incorrect,
        },
        { participantGameCode: cleanCode }
      );
      navigate(`/play/${cleanCode}/success`, { replace: true });
    } catch {
      pendingActionRef.current = 'complete';
      setPendingSync(true);
      setIsOffline(true);
    }
  }, [cleanCode, game?.difficulty, navigate]);

  const handleSubmitPuzzle = useCallback(async () => {
    if (completedSentRef.current || submitting) return;
    completedSentRef.current = true;
    setSubmitting(true);

    try {
      await api.post(
        '/api/play/submit',
        {
          placedPieces: latestProgressRef.current.placed,
          incorrectPlacements: latestProgressRef.current.incorrect,
        },
        { participantGameCode: cleanCode }
      );
      navigate(`/play/${cleanCode}/result`, { replace: true });
    } catch {
      pendingActionRef.current = 'submit';
      setPendingSync(true);
      setIsOffline(true);
      setSubmitting(false);
    }
  }, [cleanCode, navigate, submitting]);

  const toggleMute = () => {
    soundFx.muted = !muted;
    setMuted(!muted);
  };

  const scrambleSeed = useMemo(() => {
    return participant ? hashStringToNumber(participant.id) : 1;
  }, [participant]);

  if (error) {
    return (
      <div className="min-h-screen bg-[#070B19] text-slate-100 flex flex-col items-center justify-center p-6 text-center gap-4">
        <p className="text-sm text-rose-300">{error}</p>
        <button
          type="button"
          onClick={() => navigate(`/join/${cleanCode}`)}
          className="min-h-[44px] rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white"
        >
          Back to Join
        </button>
      </div>
    );
  }

  if (!game || !puzzle || !session || !participant) {
    return (
      <div className="min-h-screen bg-[#070B19] text-slate-300 flex items-center justify-center text-sm">
        Loading your puzzle board...
      </div>
    );
  }

  const isPaused = game.status === 'paused';
  const isDisabled = isPaused || game.status !== 'active' || displayMs <= 0;
  const storageKey = `pa_board_${game.id}_${participant.id}_${game.seed}`;
  const pct = Math.round((placedCount / Math.max(1, game.difficulty)) * 100);

  return (
    <div className="h-[100dvh] w-full bg-[#070B19] text-slate-100 flex flex-col overflow-hidden">
      {/* Compact Top HUD */}
      <header className="h-14 shrink-0 border-b border-slate-800/80 bg-[#0A1022]/95 px-3 sm:px-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="shrink-0 flex flex-col leading-tight">
            <span
              className={`font-mono text-base sm:text-lg font-bold tabular-nums ${
                displayMs <= 10000
                  ? 'text-rose-400'
                  : displayMs <= 20000
                    ? 'text-amber-300'
                    : 'text-white'
              }`}
            >
              {formatTimer(displayMs)}
            </span>
            <span className="font-mono text-[10px] text-indigo-300 tabular-nums">
              {formatTimer(displayElapsedMs)} elapsed
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {puzzle.title} · {participant.name}
            </p>
            <p className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
              {placedCount}/{game.difficulty} pcs ({pct}%)
              {game.penaltyEnabled && incorrectCount > 0 ? ` · ${incorrectCount} err` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isDisabled || submitting}
            onClick={handleSubmitPuzzle}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-600 hover:text-white disabled:opacity-40 transition-colors"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{submitting ? 'Saving...' : 'Submit'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHint((prev) => !prev)}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium border transition-colors ${
              showHint
                ? 'border-indigo-500/50 bg-indigo-600/25 text-indigo-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            {showHint ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Hint</span>
          </button>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {(isOffline || pendingSync) && (
        <div className="shrink-0 bg-amber-950/80 border-b border-amber-500/30 px-4 py-1.5 flex items-center justify-center gap-2 text-xs text-amber-200">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            Offline mode — Piece placement works locally, but final score submission requires
            reconnection.
          </span>
        </div>
      )}

      {/* Main Puzzle Canvas Area */}
      <div className="relative flex-1 p-2 sm:p-4 overflow-hidden">
        <JigsawCanvas
          imageUrl={puzzle.imageUrl}
          difficulty={game.difficulty}
          seed={game.seed}
          scrambleSeed={scrambleSeed}
          disabled={isDisabled}
          showReferenceGhost={showHint}
          storageKey={storageKey}
          onPieceLocked={handlePieceLocked}
          onIncorrectDrop={handleIncorrectDrop}
          onComplete={handleComplete}
        />

        {isPaused && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#070B19]/85 backdrop-blur-md p-6 text-center">
            <div className="glass-panel-strong max-w-sm rounded-2xl p-6 space-y-2">
              <h2 className="font-display text-xl font-bold text-amber-300">Game Paused</h2>
              <p className="text-sm text-slate-300">
                The organizer has paused the clock. Your progress is safely preserved.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
