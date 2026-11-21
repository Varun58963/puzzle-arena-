export type PuzzleDifficulty = 4 | 9 | 16 | 25 | 36;
export type GameStatus = 'draft' | 'waiting' | 'active' | 'paused' | 'completed' | 'cancelled';
export type SessionStatus = 'waiting' | 'playing' | 'completed' | 'timed_out' | 'ended';
export type ResultStatus = 'completed' | 'submitted' | 'timed_out' | 'ended';

export interface AdminProfile {
  id: string;
  name: string;
  email: string;
  role: 'organizer' | 'superadmin';
  isActive: boolean;
  createdAt: string;
}

export interface Puzzle {
  id: string;
  title: string;
  category: string;
  imageUrl: string;
  imagePublicId?: string;
  storageProvider: 'cloudinary' | 'local' | 'builtin';
  defaultDifficulty: PuzzleDifficulty;
  rows: number;
  columns: number;
  defaultDurationSeconds: number;
  createdAt: string;
}

export interface ScoringSettings {
  baseScore: number;
  speedBonusMax: number;
  penaltyEnabled: boolean;
  penaltyPoints: number;
}

export interface TimingSnapshot {
  status: GameStatus;
  durationMs: number;
  elapsedMs: number;
  remainingMs: number;
  isExpired: boolean;
}

export interface SessionTimingSnapshot {
  startedAt: string | null;
  elapsedMs: number;
  isRunning: boolean;
}

export interface Game {
  id: string;
  title: string;
  gameCode: string;
  puzzleId: string;
  difficulty: PuzzleDifficulty;
  durationSeconds: number;
  penaltyEnabled: boolean;
  penaltyPoints: number;
  scoringSettings: ScoringSettings;
  status: GameStatus;
  seed: number;
  startedAt: string | null;
  pausedAt: string | null;
  accumulatedPausedMs: number;
  endedAt: string | null;
  createdAt: string;
  puzzle?: Puzzle | null;
  participantCount?: number;
  playingCount?: number;
  completedCount?: number;
  timedOutCount?: number;
  timing?: TimingSnapshot;
}

export interface Participant {
  id: string;
  gameId: string;
  name: string;
  participantCode: string;
  status: 'joined' | 'playing' | 'completed' | 'timed_out' | 'cancelled';
  joinedAt: string;
  lastSeenAt: string;
}

export interface GameSession {
  id: string;
  gameId: string;
  participantId: string;
  status: SessionStatus;
  placedPieces: number;
  totalPieces: number;
  incorrectPlacements: number;
  pausedMsAtStart?: number;
  startedAt: string | null;
  completedAt: string | null;
  lastProgressAt: string;
}

export interface Result {
  id: string;
  gameId: string;
  puzzleId?: string | null;
  participantId: string;
  sessionId: string;
  participantName: string;
  participantCode: string;
  score: number;
  baseScore: number;
  timeBonus: number;
  penaltyDeducted: number;
  startedAt?: string;
  completedAt?: string;
  completionTimeMs: number;
  totalTimeSeconds?: number;
  totalPieces: number;
  placedPieces: number;
  correctElements?: number;
  totalElements?: number;
  accuracyPercentage?: number;
  incorrectPlacements: number;
  status: ResultStatus;
  submittedAt: string;
  rank?: number;
  gameTitle?: string;
  gameCode?: string;
  puzzleTitle?: string;
  durationSeconds?: number;
}

export interface ScoreboardEntry extends Result {
  rank: number;
  totalTimeSeconds: number;
  correctElements: number;
  totalElements: number;
  accuracyPercentage: number;
  startedAt: string;
  completedAt: string;
  gameTitle: string;
  gameCode: string;
  puzzleTitle: string;
}
