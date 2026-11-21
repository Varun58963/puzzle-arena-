import type { GameStatus, ScoringSettings } from '../models/Game.ts';
import type { PuzzleDifficulty } from '../models/Puzzle.ts';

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

const DIFFICULTY_MULTIPLIERS: Record<PuzzleDifficulty, number> = {
  4: 1.0,
  9: 1.15,
  16: 1.3,
  25: 1.5,
  36: 1.75,
};

export function calculateAccuracy(correctElements: number, totalElements: number): number {
  if (totalElements <= 0) return 0;
  const clampedCorrect = Math.max(0, Math.min(totalElements, Math.floor(correctElements)));
  const rawPct = (clampedCorrect / totalElements) * 100;
  return Math.round(rawPct * 100) / 100;
}

export function computeGameTiming(game: {
  status: GameStatus;
  durationSeconds: number;
  startedAt: Date | string | null;
  pausedAt: Date | string | null;
  accumulatedPausedMs: number;
}): TimingSnapshot {
  const durationMs = game.durationSeconds * 1000;
  const now = Date.now();
  const startedAtMs = game.startedAt ? new Date(game.startedAt).getTime() : null;
  const pausedAtMs = game.pausedAt ? new Date(game.pausedAt).getTime() : null;

  if (game.status === 'draft' || game.status === 'waiting' || !startedAtMs) {
    return {
      status: game.status,
      durationMs,
      elapsedMs: 0,
      remainingMs: durationMs,
      isExpired: false,
    };
  }

  if (game.status === 'completed' || game.status === 'cancelled') {
    return {
      status: game.status,
      durationMs,
      elapsedMs: durationMs,
      remainingMs: 0,
      isExpired: true,
    };
  }

  const referenceNow = game.status === 'paused' && pausedAtMs ? pausedAtMs : now;
  const rawElapsed = Math.max(0, referenceNow - startedAtMs - (game.accumulatedPausedMs || 0));
  const elapsedMs = Math.min(durationMs, rawElapsed);
  const remainingMs = Math.max(0, durationMs - elapsedMs);

  return {
    status: game.status,
    durationMs,
    elapsedMs,
    remainingMs,
    isExpired: game.status === 'active' && remainingMs <= 0,
  };
}

export function computeSessionTiming(
  session: {
    status: string;
    startedAt: Date | string | null;
    completedAt: Date | string | null;
    pausedMsAtStart?: number;
  },
  game: {
    status: GameStatus;
    durationSeconds: number;
    startedAt: Date | string | null;
    pausedAt: Date | string | null;
    accumulatedPausedMs: number;
  }
): SessionTimingSnapshot {
  const effectiveStartIso = session.startedAt
    ? new Date(session.startedAt).toISOString()
    : game.startedAt
      ? new Date(game.startedAt).toISOString()
      : null;

  if (!effectiveStartIso) {
    return { startedAt: null, elapsedMs: 0, isRunning: false };
  }

  const startedAtMs = new Date(effectiveStartIso).getTime();
  const pausedSinceSessionStart = Math.max(
    0,
    (game.accumulatedPausedMs || 0) - (session.pausedMsAtStart || 0)
  );

  if (session.completedAt) {
    const endMs = new Date(session.completedAt).getTime();
    const elapsedMs = Math.max(100, endMs - startedAtMs - pausedSinceSessionStart);
    return { startedAt: effectiveStartIso, elapsedMs, isRunning: false };
  }

  if (game.status === 'draft' || game.status === 'waiting') {
    return { startedAt: effectiveStartIso, elapsedMs: 0, isRunning: false };
  }

  const refNow =
    game.status === 'paused' && game.pausedAt ? new Date(game.pausedAt).getTime() : Date.now();
  const elapsedMs = Math.max(0, refNow - startedAtMs - pausedSinceSessionStart);
  return {
    startedAt: effectiveStartIso,
    elapsedMs,
    isRunning: game.status === 'active' && session.status === 'playing',
  };
}

export function calculateScore(params: {
  difficulty: PuzzleDifficulty;
  durationSeconds: number;
  elapsedMs: number;
  placedPieces: number;
  totalPieces: number;
  incorrectPlacements: number;
  penaltyEnabled: boolean;
  penaltyPoints: number;
  scoringSettings?: Partial<ScoringSettings>;
  status: 'completed' | 'submitted' | 'timed_out' | 'ended';
}): {
  score: number;
  baseScore: number;
  timeBonus: number;
  penaltyDeducted: number;
  completionTimeMs: number;
  totalTimeSeconds: number;
  remainingTimeMs: number;
  correctElements: number;
  totalElements: number;
  accuracyPercentage: number;
} {
  const durationMs = params.durationSeconds * 1000;
  const mult = DIFFICULTY_MULTIPLIERS[params.difficulty] || 1.0;
  const safePlaced = Math.max(0, Math.min(params.totalPieces, Math.floor(params.placedPieces)));
  const accuracyPercentage = calculateAccuracy(safePlaced, params.totalPieces);

  const usePenalty = params.scoringSettings?.penaltyEnabled ?? params.penaltyEnabled;
  const perPenalty = params.scoringSettings?.penaltyPoints ?? params.penaltyPoints;
  const configBase = params.scoringSettings?.baseScore ?? 1000;
  const configSpeedMax = params.scoringSettings?.speedBonusMax ?? 500;

  const penaltyDeducted = usePenalty
    ? Math.max(0, params.incorrectPlacements) * Math.max(0, perPenalty)
    : 0;

  const clampedElapsed = Math.max(100, Math.min(durationMs, Math.round(params.elapsedMs)));
  const totalTimeSeconds = Math.round((clampedElapsed / 1000) * 100) / 100;

  if (params.status === 'completed' && safePlaced >= params.totalPieces) {
    const remainingTimeMs = Math.max(0, durationMs - clampedElapsed);
    const baseScore = Math.round(configBase * mult);
    const speedRatio = Math.max(0, remainingTimeMs / durationMs);
    const timeBonus = Math.round(configSpeedMax * speedRatio * mult);
    const score = Math.max(100, baseScore + timeBonus - penaltyDeducted);
    return {
      score,
      baseScore,
      timeBonus,
      penaltyDeducted,
      completionTimeMs: clampedElapsed,
      totalTimeSeconds,
      remainingTimeMs,
      correctElements: safePlaced,
      totalElements: params.totalPieces,
      accuracyPercentage,
    };
  }

  const ratio = params.totalPieces > 0 ? safePlaced / params.totalPieces : 0;
  const baseScore = Math.round(configBase * 0.6 * ratio * mult);
  const score = Math.max(0, baseScore - penaltyDeducted);
  const recordedElapsed =
    params.status === 'timed_out' ? durationMs : clampedElapsed;
  const recordedSeconds = Math.round((recordedElapsed / 1000) * 100) / 100;

  return {
    score,
    baseScore,
    timeBonus: 0,
    penaltyDeducted,
    completionTimeMs: recordedElapsed,
    totalTimeSeconds: recordedSeconds,
    remainingTimeMs: Math.max(0, durationMs - recordedElapsed),
    correctElements: safePlaced,
    totalElements: params.totalPieces,
    accuracyPercentage,
  };
}

export interface RankableAttempt {
  accuracyPercentage: number;
  completionTimeMs: number;
  totalTimeSeconds?: number;
  submittedAt: string;
}

export function compareAttemptsByAccuracyAndTime<T extends RankableAttempt>(a: T, b: T): number {
  if (b.accuracyPercentage !== a.accuracyPercentage) {
    return b.accuracyPercentage - a.accuracyPercentage;
  }
  const aSec = a.totalTimeSeconds ?? Math.round((a.completionTimeMs / 1000) * 100) / 100;
  const bSec = b.totalTimeSeconds ?? Math.round((b.completionTimeMs / 1000) * 100) / 100;
  if (a.completionTimeMs !== b.completionTimeMs) {
    return a.completionTimeMs - b.completionTimeMs;
  }
  if (aSec !== bSec) {
    return aSec - bSec;
  }
  return a.submittedAt.localeCompare(b.submittedAt);
}

export function assignCompetitionRanks<T extends RankableAttempt>(
  items: T[]
): Array<T & { rank: number }> {
  const sorted = [...items].sort(compareAttemptsByAccuracyAndTime);
  let prevRank = 1;
  return sorted.map((item, idx) => {
    if (idx === 0) {
      return { ...item, rank: 1 };
    }
    const prev = sorted[idx - 1];
    const sameAccuracy = item.accuracyPercentage === prev.accuracyPercentage;
    const itemSec = item.totalTimeSeconds ?? Math.round((item.completionTimeMs / 1000) * 100) / 100;
    const prevSec = prev.totalTimeSeconds ?? Math.round((prev.completionTimeMs / 1000) * 100) / 100;
    const sameTime = item.completionTimeMs === prev.completionTimeMs || itemSec === prevSec;
    const rank = sameAccuracy && sameTime ? prevRank : idx + 1;
    prevRank = rank;
    return { ...item, rank };
  });
}
