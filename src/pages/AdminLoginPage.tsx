import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { api, getAdminToken, setAdminToken } from '../lib/api';

export function AdminLoginPage() {
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (getAdminToken()) {
      api
        .get('/api/admin/me', { adminAuth: true })
        .then(() => navigate('/admin', { replace: true }))
        .catch(() => {
          setAdminToken(null);
        });
    }

    api
      .get<{ needsSetup: boolean }>('/api/admin/setup-status')
      .then((res) => {
        if (res.needsSetup) {
          navigate('/admin/setup', { replace: true });
          return;
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ token: string }>('/api/admin/login', {
        email,
        password,
      });
      setAdminToken(res.token);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070B19] arena-grid-bg text-slate-100 flex flex-col">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="glass-panel-strong w-full max-w-md rounded-2xl p-7 shadow-2xl">
          {checking ? (
            <div className="py-10 text-center text-sm text-slate-400">
              Checking organizer status...
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 mb-5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-300">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="font-display text-xl font-bold text-white">
                    Organizer Sign In
                  </h1>
                  <p className="text-xs text-slate-400">
                    Restricted to authorized event administrators.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="organizer@college.edu"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                {error && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-sm font-semibold text-white hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 transition-all"
                >
                  {submitting ? 'Signing in...' : 'Sign In to Dashboard'}
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
