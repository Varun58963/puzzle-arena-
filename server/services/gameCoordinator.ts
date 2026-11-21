import type { Server as SocketIOServer } from 'socket.io';
import { repo, type GameRecord, type GameSessionRecord, type ResultRecord } from '../repository.ts';
import {
  assignCompetitionRanks,
  calculateScore,
  computeGameTiming,
  computeSessionTiming,
} from '../utils/scoring.ts';

let ioRef: SocketIOServer | null = null;

export function setSocketServer(io: SocketIOServer): void {
  ioRef = io;
}

export function getSocketServer(): SocketIOServer | null {
  return ioRef;
}

export async function buildAdminScoreboardEntries(filters?: {
  gameId?: string;
  status?: string;
}) {
  const filterGameId = filters?.gameId?.trim() || '';
  const filterStatus = filters?.status?.trim() || '';

  const [games, puzzles, rawResults] = await Promise.all([
    repo.listGames(),
    repo.listPuzzles(),
    filterGameId ? repo.listResultsByGame(filterGameId) : repo.listAllResults(),
  ]);

  const gameMap = new Map(games.map((g) => [g.id, g]));
  const puzzleMap = new Map(puzzles.map((p) => [p.id, p]));

  const filtered = filterStatus
    ? rawResults.filter((r) => r.status === filterStatus)
    : rawResults;

  const ranked = assignCompetitionRanks(filtered).map((r) => {
    const game = gameMap.get(r.gameId);
    const puzzle = game ? puzzleMap.get(game.puzzleId) : r.puzzleId ? puzzleMap.get(r.puzzleId) : null;
    return {
      ...r,
      gameTitle: game?.title || 'Round',
      gameCode: game?.gameCode || '',
      puzzleTitle: puzzle?.title || 'IT Puzzle',
      durationSeconds: game?.durationSeconds ?? Math.round(r.completionTimeMs / 1000),
    };
  });

  return { entries: ranked, games };
}

export async function finalizeUnfinishedSessions(
  game: GameRecord,
  finalStatus: 'timed_out' | 'ended'
): Promise<void> {
  const [sessions, participants] = await Promise.all([
    repo.listSessionsByGame(game.id),
    repo.listParticipantsByGame(game.id),
  ]);

  const participantMap = new Map(participants.map((p) => [p.id, p]));
  const nowIso = new Date().toISOString();

  for (const session of sessions) {
    if (session.status === 'completed' || session.status === 'timed_out' || session.status === 'ended') {
      continue;
    }

    const participant = participantMap.get(session.participantId);
    if (!participant) continue;

    const existingResult = await repo.findResultBySession(session.id);
    if (existingResult) continue;

    const sessionTiming = computeSessionTiming(
      { ...session, completedAt: nowIso },
      game
    );

    const scored = calculateScore({
      difficulty: game.difficulty,
      durationSeconds: game.durationSeconds,
      elapsedMs: sessionTiming.elapsedMs,
      placedPieces: session.placedPieces,
      totalPieces: session.totalPieces,
      incorrectPlacements: session.incorrectPlacements,
      penaltyEnabled: game.penaltyEnabled,
      penaltyPoints: game.penaltyPoints,
      scoringSettings: game.scoringSettings,
      status: finalStatus,
    });

    await Promise.all([
      repo.updateSession(session.id, {
        status: finalStatus,
        completedAt: nowIso,
        lastProgressAt: nowIso,
      }),
      repo.updateParticipantStatus(
        participant.id,
        finalStatus === 'timed_out' ? 'timed_out' : 'cancelled'
      ),
    ]);

    const startedAtIso =
      session.startedAt || game.startedAt || new Date(Date.now() - scored.completionTimeMs).toISOString();

    await repo.createResult({
      gameId: game.id,
      puzzleId: game.puzzleId,
      participantId: participant.id,
      sessionId: session.id,
      participantName: participant.name,
      participantCode: participant.participantCode,
      score: scored.score,
      baseScore: scored.baseScore,
      timeBonus: scored.timeBonus,
      penaltyDeducted: scored.penaltyDeducted,
      startedAt: startedAtIso,
      completedAt: nowIso,
      completionTimeMs: scored.completionTimeMs,
      totalTimeSeconds: scored.totalTimeSeconds,
      totalPieces: session.totalPieces,
      placedPieces: session.placedPieces,
      correctElements: scored.correctElements,
      totalElements: scored.totalElements,
      accuracyPercentage: scored.accuracyPercentage,
      incorrectPlacements: session.incorrectPlacements,
      status: finalStatus,
    });
  }

  await broadcastAdminScoreboard();
}

export async function syncGameExpirationIfNeeded(game: GameRecord): Promise<GameRecord> {
  if (game.status !== 'active') return game;

  const timing = computeGameTiming(game);
  if (!timing.isExpired) return game;

  const updated = await repo.updateGame(game.id, {
    status: 'completed',
    endedAt: new Date().toISOString(),
  });
  const finalGame = updated || { ...game, status: 'completed' as const };

  await finalizeUnfinishedSessions(finalGame, 'timed_out');
  await broadcastGameState(finalGame);
  await broadcastLeaderboard(finalGame.gameCode, finalGame.id);

  return finalGame;
}

export async function finalizeSingleSession(params: {
  game: GameRecord;
  session: GameSessionRecord;
  participantName: string;
  participantCode: string;
  placedPieces: number;
  incorrectPlacements: number;
  targetStatus: 'completed' | 'submitted' | 'timed_out' | 'ended';
}): Promise<{ session: GameSessionRecord; result: ResultRecord }> {
  const { game, session } = params;
  const existingResult = await repo.findResultBySession(session.id);
  if (existingResult) {
    return { session, result: existingResult };
  }

  const nowIso = new Date().toISOString();
  const sessionTiming = computeSessionTiming(
    { ...session, completedAt: nowIso },
    game
  );

  const safeCorrect = Math.max(0, Math.min(session.totalPieces, Math.floor(params.placedPieces)));
  const resolvedStatus =
    params.targetStatus === 'submitted' && safeCorrect >= session.totalPieces
      ? 'completed'
      : params.targetStatus;

  const scored = calculateScore({
    difficulty: game.difficulty,
    durationSeconds: game.durationSeconds,
    elapsedMs: sessionTiming.elapsedMs,
    placedPieces: safeCorrect,
    totalPieces: session.totalPieces,
    incorrectPlacements: params.incorrectPlacements,
    penaltyEnabled: game.penaltyEnabled,
    penaltyPoints: game.penaltyPoints,
    scoringSettings: game.scoringSettings,
    status: resolvedStatus,
  });

  const sessionFinalStatus =
    resolvedStatus === 'submitted' || resolvedStatus === 'completed'
      ? 'completed'
      : resolvedStatus;

  const [updatedSession] = await Promise.all([
    repo.updateSession(session.id, {
      status: sessionFinalStatus,
      placedPieces: safeCorrect,
      incorrectPlacements: params.incorrectPlacements,
      completedAt: nowIso,
      lastProgressAt: nowIso,
    }),
    repo.updateParticipantStatus(
      session.participantId,
      resolvedStatus === 'completed' || resolvedStatus === 'submitted' ? 'completed' : 'timed_out'
    ),
  ]);

  const startedAtIso =
    session.startedAt || game.startedAt || new Date(Date.now() - scored.completionTimeMs).toISOString();

  const result = await repo.createResult({
    gameId: game.id,
    puzzleId: game.puzzleId,
    participantId: session.participantId,
    sessionId: session.id,
    participantName: params.participantName,
    participantCode: params.participantCode,
    score: scored.score,
    baseScore: scored.baseScore,
    timeBonus: scored.timeBonus,
    penaltyDeducted: scored.penaltyDeducted,
    startedAt: startedAtIso,
    completedAt: nowIso,
    completionTimeMs: scored.completionTimeMs,
    totalTimeSeconds: scored.totalTimeSeconds,
    totalPieces: session.totalPieces,
    placedPieces: safeCorrect,
    correctElements: scored.correctElements,
    totalElements: scored.totalElements,
    accuracyPercentage: scored.accuracyPercentage,
    incorrectPlacements: params.incorrectPlacements,
    status: resolvedStatus,
  });

  await broadcastAdminUpdate(game.id);
  await broadcastAdminScoreboard();
  await broadcastLeaderboard(game.gameCode, game.id);

  return { session: updatedSession || session, result };
}

export async function broadcastGameState(game: GameRecord): Promise<void> {
  if (!ioRef) return;
  const timing = computeGameTiming(game);
  ioRef.to(`game:${game.gameCode}`).emit('game:state', {
    game,
    timing,
    serverNow: Date.now(),
  });
  ioRef.to(`admin:${game.id}`).emit('game:state', {
    game,
    timing,
    serverNow: Date.now(),
  });
}

export async function broadcastAdminUpdate(gameId: string): Promise<void> {
  if (!ioRef) return;
  const [participants, sessions, results] = await Promise.all([
    repo.listParticipantsByGame(gameId),
    repo.listSessionsByGame(gameId),
    repo.listResultsByGame(gameId),
  ]);
  ioRef.to(`admin:${gameId}`).emit('admin:participants', {
    participants,
    sessions,
    results,
  });
}

export async function broadcastAdminScoreboard(): Promise<void> {
  if (!ioRef) return;
  const { entries } = await buildAdminScoreboardEntries();
  ioRef.to('admin:scoreboard').emit('admin:scoreboard:update', { entries });
}

export async function broadcastLeaderboard(gameCode: string, gameId: string): Promise<void> {
  if (!ioRef) return;
  const results = await repo.listResultsByGame(gameId);
  ioRef.to(`leaderboard:${gameCode}`).emit('leaderboard:update', { results });
  ioRef.to(`game:${gameCode}`).emit('leaderboard:update', { results });
}

export function startExpirationSweep(): NodeJS.Timeout {
  return setInterval(async () => {
    try {
      const games = await repo.listGames();
      for (const game of games) {
        if (game.status === 'active') {
          await syncGameExpirationIfNeeded(game);
        }
      }
    } catch (err) {
      console.error('[Sweep] Error checking active game timers:', (err as Error).message);
    }
  }, 1000);
}
