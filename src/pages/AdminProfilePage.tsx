import { useEffect, useState } from 'react';
import { AdminLayout } from '../components/AdminLayout';
import { api } from '../lib/api';
import type { AdminProfile } from '../types/arena';

export function AdminProfilePage() {
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    api
      .get<{ admin: AdminProfile }>('/api/admin/me', { adminAuth: true })
      .then((res) => setAdmin(res.admin))
      .catch(() => {});
  }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'err', text: 'New passwords do not match.' });
      return;
    }
    setSaving(true);
    try {
      await api.post(
        '/api/admin/change-password',
        { currentPassword, newPassword },
        { adminAuth: true }
      );
      setMessage({ type: 'ok', text: 'Password updated successfully.' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setMessage({ type: 'err', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout title="Admin Profile" breadcrumb="Puzzle Arena / Profile">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-5 glass-panel rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Account Information</h2>
          <div className="divide-y divide-slate-800/70 text-sm">
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-400">Name</span>
              <span className="font-medium text-white">{admin?.name || '—'}</span>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-400">Email</span>
              <span className="font-mono text-slate-200">{admin?.email || '—'}</span>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-400">Role</span>
              <span className="capitalize text-indigo-300 font-medium">{admin?.role || '—'}</span>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <span className="text-slate-400">Account Created</span>
              <span className="font-mono text-xs text-slate-300">
                {admin?.createdAt ? new Date(admin.createdAt).toLocaleDateString() : '—'}
              </span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 glass-panel rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-white">Change Password</h2>
          <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                New Password (min 6 characters)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 text-sm text-white"
              />
            </div>

            {message && (
              <p
                className={`text-xs ${
                  message.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {message.text}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </section>
      </div>
    </AdminLayout>
  );
}
