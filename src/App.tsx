import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './pages/LandingPage';
import { AdminSetupPage } from './pages/AdminSetupPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { PuzzleCreationPage } from './pages/PuzzleCreationPage';
import { ManagePuzzlesPage } from './pages/ManagePuzzlesPage';
import { CreateGamePage } from './pages/CreateGamePage';
import { GameManagementPage } from './pages/GameManagementPage';
import { AdminParticipantsPage } from './pages/AdminParticipantsPage';
import { AdminResultsPage } from './pages/AdminResultsPage';
import { AdminScoreboardPage } from './pages/AdminScoreboardPage';
import { AdminProfilePage } from './pages/AdminProfilePage';
import { ParticipantJoinPage } from './pages/ParticipantJoinPage';
import { ParticipantWaitingPage } from './pages/ParticipantWaitingPage';
import { ParticipantGamePage } from './pages/ParticipantGamePage';
import { ResultPage } from './pages/ResultPage';
import { LeaderboardPage } from './pages/LeaderboardPage';

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />

          {/* Admin / Organizer Routes */}
          <Route path="/admin/setup" element={<AdminSetupPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/scoreboard" element={<AdminScoreboardPage />} />
          <Route path="/admin/puzzles/create" element={<PuzzleCreationPage />} />
          <Route path="/admin/puzzles" element={<ManagePuzzlesPage />} />
          <Route path="/admin/games/create" element={<CreateGamePage />} />
          <Route path="/admin/games" element={<GameManagementPage />} />
          <Route path="/admin/games/:gameId" element={<GameManagementPage />} />
          <Route path="/admin/participants" element={<AdminParticipantsPage />} />
          <Route path="/admin/results" element={<AdminResultsPage />} />
          <Route path="/admin/profile" element={<AdminProfilePage />} />

          {/* Participant Routes */}
          <Route path="/join" element={<ParticipantJoinPage />} />
          <Route path="/join/:code" element={<ParticipantJoinPage />} />
          <Route path="/play/:gameCode/waiting" element={<ParticipantWaitingPage />} />
          <Route path="/play/:gameCode" element={<ParticipantGamePage />} />
          <Route path="/play/:gameCode/success" element={<ResultPage mode="success" />} />
          <Route path="/play/:gameCode/timeout" element={<ResultPage mode="timeout" />} />
          <Route path="/play/:gameCode/result" element={<ResultPage mode="auto" />} />

          {/* Leaderboard */}
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/leaderboard/:gameCode" element={<LeaderboardPage />} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
