import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { api } from '../lib/api';
import type { Puzzle, PuzzleDifficulty } from '../types/arena';

const DIFFICULTIES: PuzzleDifficulty[] = [4, 9, 16, 25, 36];
const TIMER_PRESETS = [30, 60, 90, 120];

export function CreateGamePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [puzzles, setPuzzles] = useState<Puzzle[]>([]);
  const [selectedPuzzleId, setSelectedPuzzleId] = useState('');
  const [title, setTitle] = useState('');
  const [difficulty, setDifficulty] = useState<PuzzleDifficulty>(9);
  const [durationSeconds, setDurationSeconds] = useState(60);
  const [isCustomTimer, setIsCustomTimer] = useState(false);
  const [customDuration, setCustomDuration] = useState('');

  const [baseScore, setBaseScore] = useState(1000);
  const [speedBonusMax, setSpeedBonusMax] = useState(500);
  const [penaltyEnabled, setPenaltyEnabled] = useState(false);
  const [penaltyPoints, setPenaltyPoints] = useState(25);
  const [initialStatus, setInitialStatus] = useState<'waiting' | 'draft'>('waiting');
  const [customCode, setCustomCode] = useState('');

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ puzzles: Puzzle[] }>('/api/puzzles', { adminAuth: true })
      .then((res) => {
        setPuzzles(res.puzzles);
        const paramPuzzle = searchParams.get('puzzleId');
        const initial =
          res.puzzles.find((p) => p.id === paramPuzzle) || res.puzzles[0] || null;
        if (initial) {
          setSelectedPuzzleId(initial.id);
          setDifficulty(initial.defaultDifficulty);
          if (TIMER_PRESETS.includes(initial.defaultDurationSeconds)) {
            setIsCustomTimer(false);
            setDurationSeconds(initial.defaultDurationSeconds);
          } else {
            setIsCustomTimer(true);
            setCustomDuration(String(initial.defaultDurationSeconds));
          }
        }
      })
      .catch(() => {});
  }, [searchParams]);

  const handlePuzzleSelect = (id: string) => {
    setSelectedPuzzleId(id);
    const p = puzzles.find((item) => item.id === id);
    if (p) {
      setDifficulty(p.defaultDifficulty);
      if (TIMER_PRESETS.includes(p.defaultDurationSeconds)) {
        setIsCustomTimer(false);
        setDurationSeconds(p.defaultDurationSeconds);
      } else {
        setIsCustomTimer(true);
        setCustomDuration(String(p.defaultDurationSeconds));
      }
    }
  };

  const handleCreateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedPuzzleId) {
      setError('Please upload or select a puzzle first.');
      return;
    }
    const effectiveDuration = isCustomTimer
      ? Math.max(15, Math.min(1800, Number(customDuration || 60)))
      : durationSeconds;

    setCreating(true);
    try {
      const res = await api.post<{ game: { id: string } }>(
        '/api/games',
        {
          title: title.trim() || undefined,
          puzzleId: selectedPuzzleId,
          difficulty,
          durationSeconds: effectiveDuration,
          initialStatus,
          scoringSettings: {
            baseScore,
            speedBonusMax,
            penaltyEnabled,
            penaltyPoints,
          },
          customCode: customCode.trim() || undefined,
        },
        { adminAuth: true }
      );
      navigate(`/admin/games/${res.game.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const selectedPuzzle = puzzles.find((p) => p.id === selectedPuzzleId);

  return (
    <AdminLayout
      title="Create Game"
      breadcrumb="Puzzle Arena / Games / Create"
      actions={
        <Link
          to="/admin/games"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
        >
          <span>Manage Games</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-7 glass-panel rounded-2xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-white">
            Configure Competition Round
          </h2>

          <form onSubmit={handleCreateGame} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Select Puzzle Logo
              </label>
              <select
                value={selectedPuzzleId}
                onChange={(e) => handlePuzzleSelect(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              >
                {puzzles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.defaultDifficulty} pcs · {p.defaultDurationSeconds}s)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Game / Round Name
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="IT Manager Round 1 — Finals"
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Difficulty (Pieces)
                </label>
                <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
                  {DIFFICULTIES.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`min-h-[38px] rounded-lg text-xs font-mono font-semibold ${
                        difficulty === d ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Initial State
                </label>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setInitialStatus('waiting')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                      initialStatus === 'waiting' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Open Lobby
                  </button>
                  <button
                    type="button"
                    onClick={() => setInitialStatus('draft')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                      initialStatus === 'draft' ? 'bg-indigo-600 text-white' : 'text-slate-400'
                    }`}
                  >
                    Save as Draft
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Countdown Timer
              </label>
              <div className="grid grid-cols-5 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
                {TIMER_PRESETS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setIsCustomTimer(false);
                      setDurationSeconds(sec);
                    }}
                    className={`min-h-[38px] rounded-lg text-xs font-mono font-semibold ${
                      !isCustomTimer && durationSeconds === sec
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setIsCustomTimer(true)}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold ${
                    isCustomTimer ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Custom
                </button>
              </div>
              {isCustomTimer && (
                <input
                  type="number"
                  min={15}
                  max={1800}
                  required
                  value={customDuration}
                  onChange={(e) => setCustomDuration(e.target.value)}
                  placeholder="Duration in seconds (15 - 1800)"
                  className="mt-2 w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm font-mono text-white"
                />
              )}
            </div>

            {/* Configurable Scoring Rules */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-3">
              <p className="text-xs font-semibold text-slate-200">Scoring Configuration</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Base Completion Pts</label>
                  <input
                    type="number"
                    min={100}
                    max={5000}
                    value={baseScore}
                    onChange={(e) => setBaseScore(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Max Speed Bonus Pts</label>
                  <input
                    type="number"
                    min={0}
                    max={3000}
                    value={speedBonusMax}
                    onChange={(e) => setSpeedBonusMax(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer pt-1">
                <span className="text-xs text-slate-300">
                  Enable Incorrect-Placement Penalty
                </span>
                <input
                  type="checkbox"
                  checked={penaltyEnabled}
                  onChange={(e) => setPenaltyEnabled(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>

              {penaltyEnabled && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-400">Points deducted per mistake</span>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={penaltyPoints}
                    onChange={(e) => setPenaltyPoints(Number(e.target.value))}
                    className="w-24 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-white text-right"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Custom Game Code (optional — auto-generated if empty)
              </label>
              <input
                type="text"
                maxLength={8}
                value={customCode}
                onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                placeholder="Auto-generate 6-char code"
                className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm font-mono uppercase text-white"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={creating}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-sm font-semibold text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
            >
              {creating ? 'Generating Game Code...' : 'Create Game & Generate Code'}
            </button>
          </form>
        </section>

        {/* Selected Puzzle Preview */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Selected Emblem</h2>
          {selectedPuzzle ? (
            <div className="space-y-4">
              <div className="aspect-square w-full max-w-[300px] mx-auto overflow-hidden rounded-xl border border-slate-800 bg-[#0E172E]">
                <img
                  src={selectedPuzzle.imageUrl}
                  alt={selectedPuzzle.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain p-4"
                />
              </div>
              <div className="text-center">
                <p className="font-semibold text-white">{selectedPuzzle.title}</p>
                <p className="text-xs text-slate-400 mt-1">
                  {selectedPuzzle.category} · {difficulty} pieces ·{' '}
                  {isCustomTimer ? `${customDuration || 60}s` : `${durationSeconds}s`}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              No puzzles available. Upload a puzzle first.
            </p>
          )}
        </section>
      </div>
    </AdminLayout>
  );
}
