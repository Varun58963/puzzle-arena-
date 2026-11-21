import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, ArrowRight } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { api } from '../lib/api';
import type { Puzzle, PuzzleDifficulty } from '../types/arena';

const DIFFICULTIES: PuzzleDifficulty[] = [4, 9, 16, 25, 36];
const TIMER_PRESETS = [30, 60, 90, 120];
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

async function optimizeImageFile(file: File): Promise<File> {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1024;
      if (img.naturalWidth <= maxDim && img.naturalHeight <= maxDim && file.size <= 900_000) {
        resolve(file);
        return;
      }
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * scale);
      const h = Math.round(img.naturalHeight * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const outputType = file.type === 'image/jpeg' || file.type === 'image/jpg' ? 'image/jpeg' : 'image/webp';
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const ext = outputType === 'image/jpeg' ? '.jpg' : '.webp';
          const optimized = new File([blob], file.name.replace(/\.[^.]+$/, ext), {
            type: outputType,
          });
          resolve(optimized);
        },
        outputType,
        0.9
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export function PuzzleCreationPage() {
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('IT Logo');
  const [difficulty, setDifficulty] = useState<PuzzleDifficulty>(9);
  const [durationSeconds, setDurationSeconds] = useState<number>(60);
  const [customDuration, setCustomDuration] = useState('');
  const [isCustomTimer, setIsCustomTimer] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [optimizedInfo, setOptimizedInfo] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = async (selected: File | null) => {
    setError(null);
    setOptimizedInfo(null);
    if (!selected) return;

    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!validTypes.includes(selected.type.toLowerCase())) {
      setError('Unsupported format. Please select a PNG, JPG, JPEG, or WebP image.');
      return;
    }
    if (selected.size > MAX_FILE_BYTES) {
      setError('Image exceeds the 5 MB file size restriction. Please choose a smaller image.');
      return;
    }

    const optimized = await optimizeImageFile(selected);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(optimized);
    setPreviewUrl(URL.createObjectURL(optimized));
    setOptimizedInfo(
      optimized.size < selected.size
        ? `Optimized ${(selected.size / 1024).toFixed(0)} KB -> ${(optimized.size / 1024).toFixed(0)} KB`
        : `${(optimized.size / 1024).toFixed(0)} KB ready`
    );

    if (!title.trim()) {
      setTitle(selected.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] || null;
    void handleFileChange(dropped);
  };

  const handleCreatePuzzle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!file) {
      setError('Please upload an IT logo image before saving.');
      return;
    }

    const effectiveDuration = isCustomTimer
      ? Math.max(15, Math.min(1800, Number(customDuration || 60)))
      : durationSeconds;

    const formData = new FormData();
    formData.append('title', title.trim());
    formData.append('category', category.trim() || 'IT Logo');
    formData.append('defaultDifficulty', String(difficulty));
    formData.append('defaultDurationSeconds', String(effectiveDuration));
    formData.append('image', file);

    setSubmitting(true);
    try {
      const res = await api.post<{ puzzle: Puzzle }>('/api/puzzles', formData, { adminAuth: true });
      navigate(`/admin/games/create?puzzleId=${res.puzzle.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const gridSide = Math.round(Math.sqrt(difficulty));

  return (
    <AdminLayout
      title="Create Puzzle"
      breadcrumb="Puzzle Arena / Puzzles / Create"
      actions={
        <Link
          to="/admin/puzzles"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
        >
          <span>Manage Puzzles</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-7 glass-panel rounded-2xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-white">
            Upload & Configure IT Logo Puzzle
          </h2>

          <form onSubmit={handleCreatePuzzle} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Puzzle Title
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Visual Studio Code Emblem"
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Programming / Cloud / IDE"
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Difficulty (Pieces · {gridSide} × {gridSide})
              </label>
              <div className="grid grid-cols-5 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDifficulty(d)}
                    className={`min-h-[38px] rounded-lg text-xs font-mono font-semibold transition-colors ${
                      difficulty === d
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Countdown Timer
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
                    className={`min-h-[38px] rounded-lg text-xs font-mono font-semibold transition-colors ${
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
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    isCustomTimer
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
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
                  placeholder="Enter seconds (15 - 1800)"
                  className="mt-2 w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm font-mono text-white focus:border-indigo-500 focus:outline-none"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Logo Image (Drag & drop or click — PNG, JPG, JPEG, WebP · Max 5 MB)
              </label>
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-8 text-center cursor-pointer transition-colors ${
                  dragActive
                    ? 'border-indigo-400 bg-indigo-500/10'
                    : 'border-slate-700 bg-slate-900/50 hover:border-indigo-500/60'
                }`}
              >
                <Upload className="h-7 w-7 text-indigo-400 mb-2" />
                <span className="text-sm font-medium text-slate-200">
                  {file ? file.name : 'Drop IT logo image here or browse'}
                </span>
                <span className="text-xs text-slate-400 mt-1">
                  {optimizedInfo || 'Auto-optimized up to 1024px · Max 5 MB'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp"
                  onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </label>
            </div>

            {error && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-sm font-semibold text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
            >
              {submitting ? 'Saving & Optimizing...' : 'Save Puzzle & Continue to Game Setup'}
            </button>
          </form>
        </section>

        {/* Live Puzzle Preview */}
        <section className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Puzzle Cut Preview</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {gridSide} rows × {gridSide} columns ({difficulty} interlocking pieces)
            </p>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[340px] overflow-hidden rounded-xl border border-slate-700 bg-[#0E172E] flex items-center justify-center">
            {previewUrl ? (
              <>
                <img
                  src={previewUrl}
                  alt="Uploaded puzzle preview"
                  className="h-full w-full object-contain"
                />
                <div
                  className="pointer-events-none absolute inset-0 grid"
                  style={{
                    gridTemplateColumns: `repeat(${gridSide}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${gridSide}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: difficulty }).map((_, idx) => (
                    <div key={idx} className="border border-indigo-400/35" />
                  ))}
                </div>
              </>
            ) : (
              <p className="px-6 text-center text-xs text-slate-500">
                Upload an IT logo on the left to inspect its jigsaw grid proportions.
              </p>
            )}
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}
