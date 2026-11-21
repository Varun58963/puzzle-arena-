import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ImagePlus, Play, Trash2, Pencil, Search, X } from 'lucide-react';
import { AdminLayout } from '../components/AdminLayout';
import { api } from '../lib/api';
import type { Puzzle, PuzzleDifficulty } from '../types/arena';

const DIFFICULTIES: PuzzleDifficulty[] = [4, 9, 16, 25, 36];

export function ManagePuzzlesPage() {
  const navigate = useNavigate();
  const [puzzles, setPuzzles] = useState<Puzzle[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<Puzzle | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDifficulty, setEditDifficulty] = useState<PuzzleDifficulty>(9);
  const [editDuration, setEditDuration] = useState(60);
  const [saving, setSaving] = useState(false);

  const loadPuzzles = () => {
    setLoading(true);
    api
      .get<{ puzzles: Puzzle[] }>('/api/puzzles', { adminAuth: true })
      .then((res) => {
        setPuzzles(res.puzzles);
        setLoading(false);
      })
      .catch((err) => {
        setError((err as Error).message);
        setLoading(false);
      });
  };

  useEffect(() => {
    loadPuzzles();
  }, []);

  const openEdit = (p: Puzzle) => {
    setEditing(p);
    setEditTitle(p.title);
    setEditCategory(p.category);
    setEditDifficulty(p.defaultDifficulty);
    setEditDuration(p.defaultDurationSeconds);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.patch<{ puzzle: Puzzle }>(
        `/api/puzzles/${editing.id}`,
        {
          title: editTitle.trim(),
          category: editCategory.trim(),
          defaultDifficulty: editDifficulty,
          defaultDurationSeconds: editDuration,
        },
        { adminAuth: true }
      );
      setPuzzles((prev) => prev.map((p) => (p.id === editing.id ? res.puzzle : p)));
      setEditing(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/api/puzzles/${id}`, { adminAuth: true });
      setPuzzles((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const filtered = puzzles.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  return (
    <AdminLayout
      title="Manage Puzzles"
      breadcrumb="Puzzle Arena / Puzzles"
      actions={
        <Link
          to="/admin/puzzles/create"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white hover:from-indigo-500 hover:to-violet-500 whitespace-nowrap"
        >
          <ImagePlus className="h-4 w-4" />
          <span>Create Puzzle</span>
        </Link>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative max-w-xs w-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search puzzles or categories..."
              className="w-full min-h-[42px] rounded-xl border border-slate-700/80 bg-slate-900/80 pl-10 pr-4 text-xs text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <p className="text-xs text-slate-400 font-mono tabular-nums">
            {filtered.length} of {puzzles.length} puzzles
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="glass-panel rounded-2xl p-10 text-center text-sm text-slate-400">
            Loading puzzles...
          </div>
        ) : filtered.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-slate-300">No puzzles found.</p>
            <Link
              to="/admin/puzzles/create"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Upload New Puzzle
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((puzzle) => (
              <div
                key={puzzle.id}
                className="glass-panel rounded-2xl overflow-hidden flex flex-col"
              >
                <div className="aspect-square w-full bg-[#0E172E] border-b border-slate-800/80 overflow-hidden">
                  <img
                    src={puzzle.imageUrl}
                    alt={puzzle.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain p-4"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-white truncate">{puzzle.title}</h3>
                    <p className="mt-1 text-xs text-slate-400">
                      {puzzle.category} · {puzzle.rows}×{puzzle.columns} ({puzzle.defaultDifficulty}{' '}
                      pcs) · {puzzle.defaultDurationSeconds}s
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/games/create?puzzleId=${puzzle.id}`)}
                      className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600/20 border border-indigo-500/30 px-3 text-xs font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white transition-colors"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Create Game</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(puzzle)}
                      aria-label={`Edit ${puzzle.title}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(puzzle.id)}
                      aria-label={`Delete ${puzzle.title}`}
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-700/80 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Puzzle Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="glass-panel-strong w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-white">Edit Puzzle</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
                <input
                  type="text"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Default Pieces
                </label>
                <div className="grid grid-cols-5 gap-1.5 rounded-xl bg-slate-900 p-1 border border-slate-800">
                  {DIFFICULTIES.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setEditDifficulty(d)}
                      className={`min-h-[36px] rounded-lg text-xs font-mono font-semibold ${
                        editDifficulty === d ? 'bg-indigo-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Default Timer (seconds)
                </label>
                <input
                  type="number"
                  min={15}
                  max={1800}
                  value={editDuration}
                  onChange={(e) => setEditDuration(Number(e.target.value))}
                  className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm font-mono text-white"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
