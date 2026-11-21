import { AdminLayout } from '../components/AdminLayout';
import { AdminScoreboardSection } from '../components/AdminScoreboardSection';

export function AdminScoreboardPage() {
  return (
    <AdminLayout
      title="Admin Scoreboard"
      breadcrumb="Puzzle Arena / Scoreboard"
    >
      <div className="space-y-6">
        <AdminScoreboardSection />
      </div>
    </AdminLayout>
  );
}
