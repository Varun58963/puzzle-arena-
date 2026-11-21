import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { api, setParticipantToken } from '../lib/api';
import type { Game, GameSession, Result } from '../types/arena';

interface LookupResponse {
  game: Game;
  puzzleTitle: string;
}

function normalizeCodeInput(raw: string): string {
  const trimmed = raw.trim();
  const joinMatch = trimmed.match(/\/join\/([a-zA-Z0-9]+)/i);
  const extracted = joinMatch ? joinMatch[1] : trimmed;
  return extracted.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function ParticipantJoinPage() {
  const { code } = useParams<{ code?: string }>();
  const navigate = useNavigate();

  const [gameCode, setGameCode] = useState(normalizeCodeInput(code || ''));
  const [name, setName] = useState('');
  const [participantCode, setParticipantCode] = useState('');

  const [lookup, setLookup] = useState<LookupResponse | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  useEffect(() => {
    if (code) {
      setGameCode(normalizeCodeInput(code));
    }
  }, [code]);

  useEffect(() => {
    const clean = normalizeCodeInput(gameCode);
    if (clean.length < 4) {
      setLookup(null);
      setLookupError(null);
      return;
    }

    const timer = setTimeout(() => {
      api
        .get<LookupResponse>(`/api/play/lookup/${encodeURIComponent(clean)}`)
        .then((res) => {
          if (!res?.game) {
            setLookup(null);
            setLookupError('Game code not found. Check the code with the organizer.');
            return;
          }
          setLookup(res);
          setLookupError(null);
        })
        .catch((err) => {
          setLookup(null);
          setLookupError((err as Error).message);
        });
    }, 250);

    return () => clearTimeout(timer);
  }, [gameCode]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const cleanCode = normalizeCodeInput(gameCode);
    if (cleanCode.length < 4) {
      setJoinError('Please enter a valid game code.');
      return;
    }
    setJoining(true);

    try {
      const res = await api.post<{
        token: string;
        game: Game;
        session: GameSession;
        result: Result | null;
      }>('/api/play/join', {
        gameCode: cleanCode,
        name: name.trim(),
        participantCode: participantCode.trim().toUpperCase(),
      });

      if (!res?.game?.gameCode || !res?.token) {
        throw new Error('Unable to initialize your game session. Please try again.');
      }

      setParticipantToken(res.game.gameCode, res.token);

      if (res.result?.status === 'completed' || res.session?.status === 'completed') {
        navigate(`/play/${res.game.gameCode}/success`);
      } else if (res.result || res.session?.status === 'timed_out' || res.session?.status === 'ended') {
        navigate(`/play/${res.game.gameCode}/timeout`);
      } else if (res.game.status === 'active' || res.game.status === 'paused') {
        navigate(`/play/${res.game.gameCode}`);
      } else {
        navigate(`/play/${res.game.gameCode}/waiting`);
      }
    } catch (err) {
      setJoinError((err as Error).message);
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B19] arena-grid-bg text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="glass-panel-strong w-full max-w-md rounded-2xl p-6 sm:p-7 shadow-2xl">
          <h1 className="font-display text-2xl font-bold text-white">Join Competition Round</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Enter the organizer game code and your participant details.
          </p>

          <form onSubmit={handleJoin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Game Code
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={gameCode}
                onChange={(e) => setGameCode(normalizeCodeInput(e.target.value))}
                placeholder="e.g. PA7X9K"
                className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-slate-900/90 px-4 font-mono text-base font-bold uppercase tracking-widest text-white focus:border-indigo-500 focus:outline-none"
              />
              {lookup?.game && (
                <p className="mt-2 text-xs text-emerald-300">
                  {lookup.game.title} · {lookup.game.difficulty} pieces ·{' '}
                  {lookup.game.durationSeconds}s ·{' '}
                  <span className="capitalize">{lookup.game.status}</span>
                </p>
              )}
              {lookupError && <p className="mt-2 text-xs text-amber-300">{lookupError}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Your Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-slate-900/90 px-4 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Participant ID / Registration Number
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={participantCode}
                onChange={(e) => setParticipantCode(e.target.value.toUpperCase())}
                placeholder="1SI25MC006"
                className="w-full min-h-[48px] rounded-xl border border-slate-700 bg-slate-900/90 px-4 font-mono text-sm uppercase text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {joinError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {joinError}
              </p>
            )}

            <button
              type="submit"
              disabled={joining}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-sm font-semibold text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 transition-all"
            >
              <span>{joining ? 'Joining Round...' : 'Enter Lobby'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
