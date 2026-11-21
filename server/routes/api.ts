import express from 'express';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import { dbState } from '../db.ts';
import { repo } from '../repository.ts';
import type { PuzzleDifficulty } from '../models/Puzzle.ts';
import type { GameStatus, ScoringSettings } from '../models/Game.ts';
import {
  requireAdminAuth,
  requireAdminRole,
  signAdminToken,
  signParticipantToken,
  verifyParticipantToken,
  type AuthenticatedAdminRequest,
} from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { storeUploadedPuzzleImage } from '../utils/cloudinary.ts';
import {
  assignCompetitionRanks,
  computeGameTiming,
  computeSessionTiming,
} from '../utils/scoring.ts';
import {
  broadcastAdminScoreboard,
  broadcastAdminUpdate,
  broadcastGameState,
  broadcastLeaderboard,
  buildAdminScoreboardEntries,
  finalizeSingleSession,
  finalizeUnfinishedSessions,
  syncGameExpirationIfNeeded,
} from '../services/gameCoordinator.ts';

const router = express.Router();

const VALID_DIFFICULTIES = new Set([4, 9, 16, 25, 36]);

const authLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many authentication attempts. Please wait a minute and try again.',
});

const joinLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  message: 'Too many join requests from this device. Please try again shortly.',
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB strict limit
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (allowed.includes(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPG, JPEG, and WebP images are supported.'));
    }
  },
});

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getParticipantTokenFromReq(req: express.Request): string | null {
  const header = req.headers['x-participant-token'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7);
  return null;
}

// ==========================================
// HEALTH & PUBLIC SHOWCASE
// ==========================================
router.get('/health', (_req, res) => {
  res.json({ ok: true, dbMode: dbState.mode, timestamp: Date.now() });
});

router.get('/public/showcase', async (_req, res) => {
  try {
    const [puzzles, games] = await Promise.all([repo.listPuzzles(), repo.listGames()]);
    const openGames = games
      .filter((g) => g.status === 'waiting' || g.status === 'active' || g.status === 'paused')
      .slice(0, 6)
      .map((g) => ({
        id: g.id,
        title: g.title,
        gameCode: g.gameCode,
        difficulty: g.difficulty,
        durationSeconds: g.durationSeconds,
        status: g.status,
      }));
    res.json({
      puzzles: puzzles.slice(0, 6),
      openGames,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ==========================================
// ADMIN AUTHENTICATION & SETUP
// ==========================================
router.get('/admin/setup-status', async (_req, res) => {
  try {
    const count = await repo.countAdmins();
    res.json({ needsSetup: count === 0 });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/setup', authLimiter, async (req, res) => {
  try {
    const count = await repo.countAdmins();
    if (count > 0) {
      res.status(403).json({
        error: 'Initial organizer setup is already complete. Public admin registration is disabled.',
      });
      return;
    }

    const { name, email, password } = req.body as {
      name?: string;
      email?: string;
      password?: string;
    };

    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    if (!email || !email.includes('@')) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const duplicate = await repo.findAdminByEmail(email);
    if (duplicate) {
      res.status(409).json({ error: 'An administrator with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const admin = await repo.createAdmin({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      passwordHash,
      role: 'superadmin',
    });

    const token = signAdminToken({
      adminId: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    });

    res.status(201).json({
      token,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        isActive: admin.isActive,
        createdAt: admin.createdAt,
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const admin = await repo.findAdminByEmail(email);
    if (!admin) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!admin.isActive) {
      res.status(403).json({ error: 'This organizer account is deactivated.' });
      return;
    }

    const matches = await bcrypt.compare(password, admin.passwordHash);
    if (!matches) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signAdminToken({
      adminId: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    });

    res.json({
      token,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        isActive: admin.isActive,
        createdAt: admin.createdAt,
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/me', requireAdminAuth, async (req: AuthenticatedAdminRequest, res) => {
  try {
    const admin = req.admin ? await repo.findAdminById(req.admin.adminId) : null;
    if (!admin) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }
    res.json({
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        isActive: admin.isActive,
        createdAt: admin.createdAt,
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/admin/change-password', requireAdminAuth, async (req: AuthenticatedAdminRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Current password and a new password (min 6 chars) are required.' });
      return;
    }

    const admin = req.admin ? await repo.findAdminById(req.admin.adminId) : null;
    if (!admin) {
      res.status(404).json({ error: 'Admin account not found.' });
      return;
    }

    const valid = await bcrypt.compare(currentPassword, admin.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    const nextHash = await bcrypt.hash(newPassword, 10);
    await repo.updateAdminPassword(admin.id, nextHash);
    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/overview', requireAdminAuth, async (_req, res) => {
  try {
    const [puzzles, rawGames, allParticipants, results] = await Promise.all([
      repo.listPuzzles(),
      repo.listGames(),
      repo.listAllParticipants(),
      repo.listAllResults(),
    ]);

    const puzzleMap = new Map(puzzles.map((p) => [p.id, p]));
    const enrichedGames = await Promise.all(
      rawGames.map(async (rawGame) => {
        const game = await syncGameExpirationIfNeeded(rawGame);
        const [participants, gameResults] = await Promise.all([
          repo.listParticipantsByGame(game.id),
          repo.listResultsByGame(game.id),
        ]);
        return {
          ...game,
          puzzle: puzzleMap.get(game.puzzleId) || null,
          participantCount: participants.length,
          completedCount: gameResults.filter(
            (r) => r.status === 'completed' || r.status === 'submitted'
          ).length,
          timing: computeGameTiming(game),
        };
      })
    );

    const gameMap = new Map(enrichedGames.map((g) => [g.id, g]));
    const topResults = assignCompetitionRanks(results)
      .slice(0, 6)
      .map((r) => ({
        ...r,
        gameTitle: gameMap.get(r.gameId)?.title || 'Round',
        gameCode: gameMap.get(r.gameId)?.gameCode || '',
      }));

    const recentActivity = [
      ...allParticipants.slice(0, 6).map((p) => ({
        id: `join-${p.id}`,
        type: 'join' as const,
        label: `${p.name} (${p.participantCode}) joined ${gameMap.get(p.gameId)?.title || 'a game'}`,
        timestamp: p.joinedAt,
      })),
      ...results.slice(0, 6).map((r) => ({
        id: `res-${r.id}`,
        type: 'result' as const,
        label: `${r.participantName} recorded ${r.accuracyPercentage}% accuracy in ${r.totalTimeSeconds.toFixed(1)}s (${r.status.replace('_', ' ')}) in ${
          gameMap.get(r.gameId)?.title || 'round'
        }`,
        timestamp: r.submittedAt,
      })),
    ]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 8);

    res.json({
      stats: {
        totalPuzzles: puzzles.length,
        totalGames: enrichedGames.length,
        activeGames: enrichedGames.filter((g) => g.status === 'active' || g.status === 'paused').length,
        completedGames: enrichedGames.filter((g) => g.status === 'completed').length,
        totalParticipants: allParticipants.length,
        totalResults: results.length,
      },
      recentGames: enrichedGames.slice(0, 8),
      recentActivity,
      resultsOverview: topResults,
      dbMode: dbState.mode,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/admin/participants', requireAdminAuth, async (req, res) => {
  try {
    const filterGameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
    const [games, participants, sessions, results] = await Promise.all([
      repo.listGames(),
      filterGameId ? repo.listParticipantsByGame(filterGameId) : repo.listAllParticipants(),
      filterGameId ? repo.listSessionsByGame(filterGameId) : repo.listAllSessions(),
      filterGameId ? repo.listResultsByGame(filterGameId) : repo.listAllResults(),
    ]);

    const gameMap = new Map(games.map((g) => [g.id, g]));
    const sessionMap = new Map(sessions.map((s) => [`${s.gameId}:${s.participantId}`, s]));
    const resultMap = new Map(results.map((r) => [`${r.gameId}:${r.participantId}`, r]));

    const rows = participants.map((p) => {
      const game = gameMap.get(p.gameId);
      const session = sessionMap.get(`${p.gameId}:${p.id}`);
      const result = resultMap.get(`${p.gameId}:${p.id}`);
      return {
        ...p,
        gameTitle: game?.title || 'Deleted Round',
        gameCode: game?.gameCode || '',
        placedPieces: session?.placedPieces ?? 0,
        totalPieces: session?.totalPieces ?? game?.difficulty ?? 9,
        incorrectPlacements: session?.incorrectPlacements ?? 0,
        sessionStatus: session?.status || 'waiting',
        score: result?.score ?? null,
        completionTimeMs: result?.completionTimeMs ?? null,
      };
    });

    res.json({ participants: rows, games });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get(
  '/admin/scoreboard',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const gameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const { entries, games } = await buildAdminScoreboardEntries({ gameId, status });
      res.json({ entries, games });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

router.get(
  '/admin/scoreboard/export.csv',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const gameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const { entries } = await buildAdminScoreboardEntries({ gameId, status });

      const headers = [
        'Rank',
        'Participant Name',
        'Participant ID',
        'Game Name',
        'Puzzle Title',
        'Time Taken (s)',
        'Accuracy (%)',
        'Correct Elements',
        'Total Elements',
        'Status',
        'Started At',
        'Completed At',
      ];

      const rows = entries.map((r) => [
        r.rank,
        r.participantName,
        r.participantCode,
        r.gameTitle,
        r.puzzleTitle,
        r.totalTimeSeconds.toFixed(2),
        r.accuracyPercentage,
        r.correctElements,
        r.totalElements,
        r.status,
        r.startedAt,
        r.completedAt,
      ]);

      const csv = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((row) => row.map(escapeCsvCell).join(',')),
      ].join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="puzzle-arena-scoreboard.csv"');
      res.send(csv);
    } catch (err) {
      res.status(500).send((err as Error).message);
    }
  }
);

router.get(
  '/admin/results',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const filterGameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const [games, puzzles, rawResults] = await Promise.all([
        repo.listGames(),
        repo.listPuzzles(),
        filterGameId ? repo.listResultsByGame(filterGameId) : repo.listAllResults(),
      ]);

      const gameMap = new Map(games.map((g) => [g.id, g]));
      const puzzleMap = new Map(puzzles.map((p) => [p.id, p]));

      const ranked = assignCompetitionRanks(rawResults);

      const results = ranked.map((r) => {
        const game = gameMap.get(r.gameId);
        const puzzle = game ? puzzleMap.get(game.puzzleId) : null;
        return {
          ...r,
          gameTitle: game?.title || 'Round',
          gameCode: game?.gameCode || '',
          puzzleTitle: puzzle?.title || 'IT Puzzle',
          durationSeconds: game?.durationSeconds ?? Math.round(r.completionTimeMs / 1000),
        };
      });

      res.json({ results, games });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

router.get(
  '/admin/results/export.csv',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const filterGameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const [games, rawResults] = await Promise.all([
        repo.listGames(),
        filterGameId ? repo.listResultsByGame(filterGameId) : repo.listAllResults(),
      ]);
      const gameMap = new Map(games.map((g) => [g.id, g]));
      const ranked = assignCompetitionRanks(rawResults);

      const headers = [
        'Rank',
        'Participant Name',
        'Participant ID',
        'Game Name',
        'Game Code',
        'Accuracy (%)',
        'Completion Time (s)',
        'Correct Elements',
        'Total Elements',
        'Score',
        'Incorrect Placements',
        'Status',
        'Submitted At',
      ];

      const rows = ranked.map((r) => {
        const g = gameMap.get(r.gameId);
        return [
          r.rank,
          r.participantName,
          r.participantCode,
          g?.title || 'Round',
          g?.gameCode || '',
          r.accuracyPercentage,
          r.totalTimeSeconds.toFixed(2),
          r.correctElements,
          r.totalElements,
          r.score,
          r.incorrectPlacements,
          r.status,
          r.submittedAt,
        ];
      });

      const csv = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((row) => row.map(escapeCsvCell).join(',')),
      ].join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="puzzle-arena-all-results.csv"');
      res.send(csv);
    } catch (err) {
      res.status(500).send((err as Error).message);
    }
  }
);

router.post(
  '/admin/reset-all-results',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (_req, res) => {
    try {
      await repo.resetAllEventResults();
      const games = await repo.listGames();
      for (const game of games) {
        const nextStatus: GameStatus = game.status === 'draft' ? 'draft' : 'waiting';
        const resetGame = await repo.updateGame(game.id, {
          status: nextStatus,
          startedAt: null,
          pausedAt: null,
          accumulatedPausedMs: 0,
          endedAt: null,
        });
        if (resetGame) {
          await broadcastGameState(resetGame);
          await broadcastAdminUpdate(resetGame.id);
          await broadcastLeaderboard(resetGame.gameCode, resetGame.id);
        }
      }
      await broadcastAdminScoreboard();
      res.json({ ok: true, message: 'All event participant sessions and results have been cleared.' });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

// ==========================================
// PUZZLES MANAGEMENT
// ==========================================
router.get('/puzzles', requireAdminAuth, async (_req, res) => {
  try {
    const puzzles = await repo.listPuzzles();
    res.json({ puzzles });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/puzzles', requireAdminAuth, (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      res.status(400).json({ error: (err as Error).message });
      return;
    }
    next();
  });
}, async (req: AuthenticatedAdminRequest, res) => {
  try {
    const { title, category, defaultDifficulty, defaultDurationSeconds } = req.body as {
      title?: string;
      category?: string;
      defaultDifficulty?: string;
      defaultDurationSeconds?: string;
    };

    if (!title || title.trim().length < 2) {
      res.status(400).json({ error: 'Puzzle title is required (min 2 characters).' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Please upload a PNG, JPG, JPEG, or WebP puzzle image.' });
      return;
    }

    const diffNum = Number(defaultDifficulty || 9);
    const difficulty = (VALID_DIFFICULTIES.has(diffNum) ? diffNum : 9) as PuzzleDifficulty;
    const gridSide = Math.round(Math.sqrt(difficulty));
    const durationNum = Math.max(15, Math.min(1800, Number(defaultDurationSeconds || 60)));

    const uploaded = await storeUploadedPuzzleImage(req.file);

    const puzzle = await repo.createPuzzle({
      title: title.trim(),
      category: (category || 'IT Logo').trim(),
      imageUrl: uploaded.imageUrl,
      imagePublicId: uploaded.imagePublicId,
      storageProvider: uploaded.storageProvider,
      defaultDifficulty: difficulty,
      rows: gridSide,
      columns: gridSide,
      defaultDurationSeconds: durationNum,
      createdBy: req.admin?.adminId || null,
    });

    res.status(201).json({ puzzle });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch('/puzzles/:id', requireAdminAuth, async (req, res) => {
  try {
    const { title, category, defaultDifficulty, defaultDurationSeconds } = req.body as {
      title?: string;
      category?: string;
      defaultDifficulty?: number;
      defaultDurationSeconds?: number;
    };

    const patch: Record<string, unknown> = {};
    if (title && title.trim().length >= 2) patch.title = title.trim();
    if (category) patch.category = category.trim();
    if (defaultDifficulty && VALID_DIFFICULTIES.has(Number(defaultDifficulty))) {
      const d = Number(defaultDifficulty) as PuzzleDifficulty;
      const side = Math.round(Math.sqrt(d));
      patch.defaultDifficulty = d;
      patch.rows = side;
      patch.columns = side;
    }
    if (defaultDurationSeconds !== undefined) {
      patch.defaultDurationSeconds = Math.max(15, Math.min(1800, Number(defaultDurationSeconds)));
    }

    const updated = await repo.updatePuzzle(req.params.id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Puzzle not found.' });
      return;
    }
    res.json({ puzzle: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/puzzles/:id', requireAdminAuth, async (req, res) => {
  try {
    const deleted = await repo.deletePuzzle(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Puzzle not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ==========================================
// GAMES MANAGEMENT
// ==========================================
router.get('/games', requireAdminAuth, async (_req, res) => {
  try {
    const [rawGames, puzzles] = await Promise.all([repo.listGames(), repo.listPuzzles()]);
    const puzzleMap = new Map(puzzles.map((p) => [p.id, p]));

    const games = await Promise.all(
      rawGames.map(async (raw) => {
        const game = await syncGameExpirationIfNeeded(raw);
        const [participants, sessions, results] = await Promise.all([
          repo.listParticipantsByGame(game.id),
          repo.listSessionsByGame(game.id),
          repo.listResultsByGame(game.id),
        ]);
        return {
          ...game,
          puzzle: puzzleMap.get(game.puzzleId) || null,
          participantCount: participants.length,
          playingCount: sessions.filter((s) => s.status === 'playing').length,
          completedCount: results.filter((r) => r.status === 'completed').length,
          timedOutCount: results.filter((r) => r.status === 'timed_out').length,
          timing: computeGameTiming(game),
        };
      })
    );

    res.json({ games });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games', requireAdminAuth, async (req: AuthenticatedAdminRequest, res) => {
  try {
    const {
      title,
      puzzleId,
      difficulty,
      durationSeconds,
      penaltyEnabled,
      penaltyPoints,
      scoringSettings,
      initialStatus,
      customCode,
    } = req.body as {
      title?: string;
      puzzleId?: string;
      difficulty?: number;
      durationSeconds?: number;
      penaltyEnabled?: boolean;
      penaltyPoints?: number;
      scoringSettings?: Partial<ScoringSettings>;
      initialStatus?: 'draft' | 'waiting';
      customCode?: string;
    };

    if (!puzzleId) {
      res.status(400).json({ error: 'Please select a puzzle.' });
      return;
    }

    const puzzle = await repo.findPuzzleById(puzzleId);
    if (!puzzle) {
      res.status(404).json({ error: 'Selected puzzle not found.' });
      return;
    }

    const diffNum = Number(difficulty ?? puzzle.defaultDifficulty);
    if (!VALID_DIFFICULTIES.has(diffNum)) {
      res.status(400).json({ error: 'Difficulty must be 4, 9, 16, 25, or 36 pieces.' });
      return;
    }

    const durNum = Math.max(15, Math.min(1800, Number(durationSeconds ?? puzzle.defaultDurationSeconds)));

    let gameCode = '';
    if (customCode && customCode.trim().length >= 4) {
      const cleaned = customCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      const exists = await repo.findGameByCode(cleaned);
      if (exists) {
        res.status(409).json({ error: `Game code "${cleaned}" is already in use.` });
        return;
      }
      gameCode = cleaned;
    } else {
      gameCode = await repo.generateUniqueGameCode();
    }

    const resolvedScoring: ScoringSettings = {
      baseScore: Math.max(100, Math.min(5000, Number(scoringSettings?.baseScore ?? 1000))),
      speedBonusMax: Math.max(0, Math.min(3000, Number(scoringSettings?.speedBonusMax ?? 500))),
      penaltyEnabled: Boolean(scoringSettings?.penaltyEnabled ?? penaltyEnabled),
      penaltyPoints: Math.max(0, Math.min(500, Number(scoringSettings?.penaltyPoints ?? penaltyPoints ?? 25))),
    };

    const game = await repo.createGame({
      title: (title && title.trim()) || `${puzzle.title} Round`,
      gameCode,
      puzzleId: puzzle.id,
      difficulty: diffNum as PuzzleDifficulty,
      durationSeconds: durNum,
      penaltyEnabled: resolvedScoring.penaltyEnabled,
      penaltyPoints: resolvedScoring.penaltyPoints,
      scoringSettings: resolvedScoring,
      status: initialStatus === 'draft' ? 'draft' : 'waiting',
      createdBy: req.admin?.adminId || null,
    });

    res.status(201).json({ game, puzzle });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/games/:id', requireAdminAuth, async (req, res) => {
  try {
    const raw = await repo.findGameById(req.params.id);
    if (!raw) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    const game = await syncGameExpirationIfNeeded(raw);
    const [puzzle, participants, sessions, results] = await Promise.all([
      repo.findPuzzleById(game.puzzleId),
      repo.listParticipantsByGame(game.id),
      repo.listSessionsByGame(game.id),
      repo.listResultsByGame(game.id),
    ]);

    res.json({
      game,
      puzzle,
      participants,
      sessions,
      results,
      timing: computeGameTiming(game),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games/:id/publish', requireAdminAuth, async (req, res) => {
  try {
    const game = await repo.findGameById(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    if (game.status !== 'draft') {
      res.json({ game, timing: computeGameTiming(game) });
      return;
    }
    const updated = await repo.updateGame(game.id, { status: 'waiting' });
    if (updated) await broadcastGameState(updated);
    res.json({ game: updated, timing: computeGameTiming(updated || game) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games/:id/start', requireAdminAuth, async (req, res) => {
  try {
    const game = await repo.findGameById(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    if (game.status === 'active') {
      res.json({ game, timing: computeGameTiming(game) });
      return;
    }
    if (game.status === 'completed' || game.status === 'cancelled') {
      res.status(400).json({ error: 'Game has already ended. Reset it to play again.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const updated = await repo.updateGame(game.id, {
      status: 'active',
      startedAt: nowIso,
      pausedAt: null,
      accumulatedPausedMs: 0,
      endedAt: null,
    });
    if (!updated) {
      res.status(500).json({ error: 'Failed to start game.' });
      return;
    }

    await repo.activateWaitingSessionsForGame(updated.id, nowIso);
    await broadcastGameState(updated);
    await broadcastAdminUpdate(updated.id);

    res.json({ game: updated, timing: computeGameTiming(updated) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games/:id/pause', requireAdminAuth, async (req, res) => {
  try {
    const raw = await repo.findGameById(req.params.id);
    if (!raw) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    const game = await syncGameExpirationIfNeeded(raw);
    if (game.status !== 'active') {
      res.status(400).json({ error: 'Only an active game can be paused.' });
      return;
    }

    const updated = await repo.updateGame(game.id, {
      status: 'paused',
      pausedAt: new Date().toISOString(),
    });
    if (!updated) {
      res.status(500).json({ error: 'Failed to pause game.' });
      return;
    }

    await broadcastGameState(updated);
    res.json({ game: updated, timing: computeGameTiming(updated) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games/:id/resume', requireAdminAuth, async (req, res) => {
  try {
    const game = await repo.findGameById(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    if (game.status !== 'paused' || !game.pausedAt) {
      res.status(400).json({ error: 'Only a paused game can be resumed.' });
      return;
    }

    const pausedDuration = Math.max(0, Date.now() - new Date(game.pausedAt).getTime());
    const updated = await repo.updateGame(game.id, {
      status: 'active',
      pausedAt: null,
      accumulatedPausedMs: (game.accumulatedPausedMs || 0) + pausedDuration,
    });
    if (!updated) {
      res.status(500).json({ error: 'Failed to resume game.' });
      return;
    }

    await broadcastGameState(updated);
    res.json({ game: updated, timing: computeGameTiming(updated) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games/:id/end', requireAdminAuth, async (req, res) => {
  try {
    const game = await repo.findGameById(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    const updated = await repo.updateGame(game.id, {
      status: 'completed',
      endedAt: new Date().toISOString(),
    });
    const finalGame = updated || { ...game, status: 'completed' as const };
    await finalizeUnfinishedSessions(finalGame, 'ended');
    await broadcastGameState(finalGame);
    await broadcastAdminUpdate(finalGame.id);
    await broadcastLeaderboard(finalGame.gameCode, finalGame.id);
    await broadcastAdminScoreboard();

    res.json({ game: finalGame, timing: computeGameTiming(finalGame) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games/:id/cancel', requireAdminAuth, async (req, res) => {
  try {
    const game = await repo.findGameById(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    const updated = await repo.updateGame(game.id, {
      status: 'cancelled',
      endedAt: new Date().toISOString(),
    });
    const finalGame = updated || { ...game, status: 'cancelled' as const };
    await finalizeUnfinishedSessions(finalGame, 'ended');
    await broadcastGameState(finalGame);
    await broadcastAdminUpdate(finalGame.id);
    await broadcastAdminScoreboard();
    res.json({ game: finalGame, timing: computeGameTiming(finalGame) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/games/:id/reset', requireAdminAuth, async (req, res) => {
  try {
    const game = await repo.findGameById(req.params.id);
    if (!game) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    await repo.resetGameResults(game.id);
    const updated = await repo.updateGame(game.id, {
      status: 'waiting',
      startedAt: null,
      pausedAt: null,
      accumulatedPausedMs: 0,
      endedAt: null,
      seed: Math.floor(Math.random() * 1_000_000_000),
    });
    if (updated) {
      await broadcastGameState(updated);
      await broadcastAdminUpdate(updated.id);
      await broadcastLeaderboard(updated.gameCode, updated.id);
      await broadcastAdminScoreboard();
    }
    res.json({ game: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/games/:id', requireAdminAuth, async (req, res) => {
  try {
    await repo.deleteGameAndRelated(req.params.id);
    await broadcastAdminScoreboard();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ==========================================
// PARTICIPANT GAMEPLAY
// ==========================================
router.get('/play/lookup/:gameCode', async (req, res) => {
  try {
    const raw = await repo.findGameByCode(req.params.gameCode);
    if (!raw) {
      res.status(404).json({ error: 'Game code not found. Check the code with the organizer.' });
      return;
    }
    const game = await syncGameExpirationIfNeeded(raw);
    const puzzle = await repo.findPuzzleById(game.puzzleId);
    res.json({
      game: {
        id: game.id,
        title: game.title,
        gameCode: game.gameCode,
        difficulty: game.difficulty,
        durationSeconds: game.durationSeconds,
        penaltyEnabled: game.penaltyEnabled,
        penaltyPoints: game.penaltyPoints,
        status: game.status,
      },
      puzzleTitle: puzzle?.title || 'IT Puzzle',
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/play/join', joinLimiter, async (req, res) => {
  try {
    const { gameCode, name, participantCode } = req.body as {
      gameCode?: string;
      name?: string;
      participantCode?: string;
    };

    if (!gameCode || !name || !participantCode) {
      res.status(400).json({ error: 'Game code, participant name, and participant ID are required.' });
      return;
    }

    const rawGame = await repo.findGameByCode(gameCode);
    if (!rawGame) {
      res.status(404).json({ error: 'Invalid game code. Please verify with your organizer.' });
      return;
    }

    const game = await syncGameExpirationIfNeeded(rawGame);
    if (game.status === 'draft') {
      res.status(400).json({ error: 'This game round has not been opened by the organizer yet.' });
      return;
    }
    if (game.status === 'cancelled') {
      res.status(400).json({ error: 'This game round was cancelled by the organizer.' });
      return;
    }

    const puzzle = await repo.findPuzzleById(game.puzzleId);
    if (!puzzle) {
      res.status(404).json({ error: 'Puzzle asset for this game is unavailable.' });
      return;
    }

    const { participant, isRejoin, nameConflict } = await repo.findOrCreateParticipant({
      gameId: game.id,
      name,
      participantCode,
    });

    if (nameConflict) {
      res.status(409).json({
        error: 'This Participant ID is already registered in this round under a different name.',
      });
      return;
    }

    if (game.status === 'completed' && !isRejoin) {
      res.status(400).json({ error: 'This game round has already ended.' });
      return;
    }

    const initialStatus =
      game.status === 'active' || game.status === 'paused'
        ? 'playing'
        : game.status === 'completed'
          ? 'ended'
          : 'waiting';

    if (initialStatus === 'playing' && participant.status === 'joined') {
      await repo.updateParticipantStatus(participant.id, 'playing');
    }

    const sessionStartIso =
      initialStatus === 'playing' ? new Date().toISOString() : null;

    const session = await repo.findOrCreateSession({
      gameId: game.id,
      participantId: participant.id,
      totalPieces: game.difficulty,
      initialStatus,
      startedAt: sessionStartIso,
      pausedMsAtStart: initialStatus === 'playing' ? game.accumulatedPausedMs || 0 : 0,
    });

    const result = await repo.findResultBySession(session.id);

    const token = signParticipantToken({
      participantId: participant.id,
      gameId: game.id,
      gameCode: game.gameCode,
      participantCode: participant.participantCode,
      name: participant.name,
    });

    await broadcastAdminUpdate(game.id);

    res.status(201).json({
      token,
      participant,
      game,
      puzzle,
      session,
      result,
      timing: computeGameTiming(game),
      sessionTiming: computeSessionTiming(session, game),
      serverNow: Date.now(),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/play/state/:gameCode', async (req, res) => {
  try {
    const token = getParticipantTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: 'Participant session token required.' });
      return;
    }
    let decoded;
    try {
      decoded = verifyParticipantToken(token);
    } catch {
      res.status(401).json({ error: 'Invalid participant session token.' });
      return;
    }

    const rawGame = await repo.findGameByCode(req.params.gameCode);
    if (!rawGame || rawGame.id !== decoded.gameId) {
      res.status(404).json({ error: 'Game session not found.' });
      return;
    }

    const game = await syncGameExpirationIfNeeded(rawGame);
    const [puzzle, participant, session] = await Promise.all([
      repo.findPuzzleById(game.puzzleId),
      repo.findParticipantById(decoded.participantId),
      repo.findSession(game.id, decoded.participantId),
    ]);

    if (!participant || !session) {
      res.status(404).json({ error: 'Participant session no longer exists (game may have been reset).' });
      return;
    }

    const result = await repo.findResultBySession(session.id);

    res.json({
      participant,
      game,
      puzzle,
      session,
      result,
      timing: computeGameTiming(game),
      sessionTiming: computeSessionTiming(session, game),
      serverNow: Date.now(),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/play/progress', async (req, res) => {
  try {
    const token = getParticipantTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: 'Participant token required.' });
      return;
    }
    const decoded = verifyParticipantToken(token);
    const rawGame = await repo.findGameById(decoded.gameId);
    if (!rawGame) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }

    const game = await syncGameExpirationIfNeeded(rawGame);
    const session = await repo.findSession(game.id, decoded.participantId);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    if (session.status === 'completed' || session.status === 'timed_out' || session.status === 'ended') {
      const result = await repo.findResultBySession(session.id);
      res.json({
        game,
        session,
        result,
        timing: computeGameTiming(game),
        sessionTiming: computeSessionTiming(session, game),
      });
      return;
    }

    if (game.status === 'paused' || game.status === 'waiting' || game.status === 'draft') {
      res.status(409).json({ error: 'Game clock is not currently active.' });
      return;
    }

    // Server ignores any client-submitted accuracy, completionTimeMs, score, or timestamps
    const { placedPieces, incorrectPlacements } = req.body as {
      placedPieces?: number;
      incorrectPlacements?: number;
    };

    const parsedPlaced = Number(placedPieces ?? session.placedPieces);
    const safePlaced = Number.isFinite(parsedPlaced)
      ? Math.max(session.placedPieces, Math.min(session.totalPieces, Math.floor(parsedPlaced)))
      : session.placedPieces;

    const parsedIncorrect = Number(incorrectPlacements ?? session.incorrectPlacements);
    const safeIncorrect = Number.isFinite(parsedIncorrect)
      ? Math.max(session.incorrectPlacements, Math.floor(parsedIncorrect))
      : session.incorrectPlacements;

    if (game.status === 'completed' || game.status === 'cancelled') {
      const finalized = await finalizeSingleSession({
        game,
        session,
        participantName: decoded.name,
        participantCode: decoded.participantCode,
        placedPieces: safePlaced,
        incorrectPlacements: safeIncorrect,
        targetStatus: 'timed_out',
      });
      res.json({
        game,
        session: finalized.session,
        result: finalized.result,
        timing: computeGameTiming(game),
        sessionTiming: computeSessionTiming(finalized.session, game),
      });
      return;
    }

    const updated = await repo.updateSession(session.id, {
      placedPieces: safePlaced,
      incorrectPlacements: safeIncorrect,
      lastProgressAt: new Date().toISOString(),
    });

    await broadcastAdminUpdate(game.id);

    const activeSession = updated || session;
    res.json({
      game,
      session: activeSession,
      result: null,
      timing: computeGameTiming(game),
      sessionTiming: computeSessionTiming(activeSession, game),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/play/complete', async (req, res) => {
  try {
    const token = getParticipantTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: 'Participant token required.' });
      return;
    }
    const decoded = verifyParticipantToken(token);
    const rawGame = await repo.findGameById(decoded.gameId);
    if (!rawGame) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }

    const game = await syncGameExpirationIfNeeded(rawGame);
    const session = await repo.findSession(game.id, decoded.participantId);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    const existingResult = await repo.findResultBySession(session.id);
    if (existingResult) {
      res.json({
        game,
        session,
        result: existingResult,
        timing: computeGameTiming(game),
        sessionTiming: computeSessionTiming(session, game),
      });
      return;
    }

    // Server computes exact timestamps and accuracy; any client-sent accuracy or completionTime is ignored
    const { placedPieces, incorrectPlacements } = req.body as {
      placedPieces?: number;
      incorrectPlacements?: number;
    };

    const parsedIncorrect = Number(incorrectPlacements ?? session.incorrectPlacements);
    const safeIncorrect = Number.isFinite(parsedIncorrect)
      ? Math.max(session.incorrectPlacements, Math.floor(parsedIncorrect))
      : session.incorrectPlacements;

    const requestedPlaced =
      placedPieces !== undefined && Number.isFinite(Number(placedPieces))
        ? Math.max(session.placedPieces, Math.min(session.totalPieces, Math.floor(Number(placedPieces))))
        : session.totalPieces;

    const timing = computeGameTiming(game);
    if (game.status === 'completed' || game.status === 'cancelled' || timing.isExpired) {
      const finalized = await finalizeSingleSession({
        game,
        session,
        participantName: decoded.name,
        participantCode: decoded.participantCode,
        placedPieces: requestedPlaced,
        incorrectPlacements: safeIncorrect,
        targetStatus: 'timed_out',
      });
      res.json({
        game,
        session: finalized.session,
        result: finalized.result,
        timing,
        sessionTiming: computeSessionTiming(finalized.session, game),
      });
      return;
    }

    const finalTargetStatus = requestedPlaced >= session.totalPieces ? 'completed' : 'submitted';
    const finalized = await finalizeSingleSession({
      game,
      session,
      participantName: decoded.name,
      participantCode: decoded.participantCode,
      placedPieces: requestedPlaced,
      incorrectPlacements: safeIncorrect,
      targetStatus: finalTargetStatus,
    });

    res.json({
      game,
      session: finalized.session,
      result: finalized.result,
      timing: computeGameTiming(game),
      sessionTiming: computeSessionTiming(finalized.session, game),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/play/submit', async (req, res) => {
  try {
    const token = getParticipantTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: 'Participant token required.' });
      return;
    }
    const decoded = verifyParticipantToken(token);
    const rawGame = await repo.findGameById(decoded.gameId);
    if (!rawGame) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }

    const game = await syncGameExpirationIfNeeded(rawGame);
    const session = await repo.findSession(game.id, decoded.participantId);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    const existingResult = await repo.findResultBySession(session.id);
    if (existingResult) {
      res.json({
        game,
        session,
        result: existingResult,
        timing: computeGameTiming(game),
        sessionTiming: computeSessionTiming(session, game),
      });
      return;
    }

    const { placedPieces, incorrectPlacements } = req.body as {
      placedPieces?: number;
      incorrectPlacements?: number;
    };

    const parsedPlaced = Number(placedPieces ?? session.placedPieces);
    const safePlaced = Number.isFinite(parsedPlaced)
      ? Math.max(session.placedPieces, Math.min(session.totalPieces, Math.floor(parsedPlaced)))
      : session.placedPieces;

    const parsedIncorrect = Number(incorrectPlacements ?? session.incorrectPlacements);
    const safeIncorrect = Number.isFinite(parsedIncorrect)
      ? Math.max(session.incorrectPlacements, Math.floor(parsedIncorrect))
      : session.incorrectPlacements;

    const finalized = await finalizeSingleSession({
      game,
      session,
      participantName: decoded.name,
      participantCode: decoded.participantCode,
      placedPieces: safePlaced,
      incorrectPlacements: safeIncorrect,
      targetStatus: safePlaced >= session.totalPieces ? 'completed' : 'submitted',
    });

    res.json({
      game,
      session: finalized.session,
      result: finalized.result,
      timing: computeGameTiming(game),
      sessionTiming: computeSessionTiming(finalized.session, game),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/play/timeout', async (req, res) => {
  try {
    const token = getParticipantTokenFromReq(req);
    if (!token) {
      res.status(401).json({ error: 'Participant token required.' });
      return;
    }
    const decoded = verifyParticipantToken(token);
    const rawGame = await repo.findGameById(decoded.gameId);
    if (!rawGame) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    const game = await syncGameExpirationIfNeeded(rawGame);
    const session = await repo.findSession(game.id, decoded.participantId);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    const existingResult = await repo.findResultBySession(session.id);
    if (existingResult) {
      res.json({
        game,
        session,
        result: existingResult,
        timing: computeGameTiming(game),
        sessionTiming: computeSessionTiming(session, game),
      });
      return;
    }

    const { placedPieces, incorrectPlacements } = req.body as {
      placedPieces?: number;
      incorrectPlacements?: number;
    };

    const parsedPlaced = Number(placedPieces ?? session.placedPieces);
    const safePlaced = Number.isFinite(parsedPlaced)
      ? Math.max(session.placedPieces, Math.min(session.totalPieces - 1, Math.floor(parsedPlaced)))
      : session.placedPieces;

    const parsedIncorrect = Number(incorrectPlacements ?? session.incorrectPlacements);
    const safeIncorrect = Number.isFinite(parsedIncorrect)
      ? Math.max(session.incorrectPlacements, Math.floor(parsedIncorrect))
      : session.incorrectPlacements;

    const finalized = await finalizeSingleSession({
      game,
      session,
      participantName: decoded.name,
      participantCode: decoded.participantCode,
      placedPieces: safePlaced,
      incorrectPlacements: safeIncorrect,
      targetStatus: 'timed_out',
    });

    res.json({
      game,
      session: finalized.session,
      result: finalized.result,
      timing: computeGameTiming(game),
      sessionTiming: computeSessionTiming(finalized.session, game),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ==========================================
// LEADERBOARD & CSV EXPORT
// ==========================================
router.get('/leaderboard', async (_req, res) => {
  try {
    const [games, puzzles] = await Promise.all([repo.listGames(), repo.listPuzzles()]);
    const puzzleMap = new Map(puzzles.map((p) => [p.id, p]));

    const gameList = await Promise.all(
      games.map(async (raw) => {
        const game = await syncGameExpirationIfNeeded(raw);
        const results = await repo.listResultsByGame(game.id);
        return {
          id: game.id,
          title: game.title,
          gameCode: game.gameCode,
          difficulty: game.difficulty,
          durationSeconds: game.durationSeconds,
          status: game.status,
          puzzleTitle: puzzleMap.get(game.puzzleId)?.title || 'Puzzle',
          resultCount: results.length,
          createdAt: game.createdAt,
        };
      })
    );

    res.json({ games: gameList });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/leaderboard/:gameCode', async (req, res) => {
  try {
    const raw = await repo.findGameByCode(req.params.gameCode);
    if (!raw) {
      res.status(404).json({ error: 'Game not found for leaderboard.' });
      return;
    }
    const game = await syncGameExpirationIfNeeded(raw);
    const [puzzle, results, participants] = await Promise.all([
      repo.findPuzzleById(game.puzzleId),
      repo.listResultsByGame(game.id),
      repo.listParticipantsByGame(game.id),
    ]);

    const enrichedResults = assignCompetitionRanks(results).map((r) => ({
      ...r,
      gameTitle: game.title,
      gameCode: game.gameCode,
    }));

    res.json({
      game,
      puzzle,
      participantCount: participants.length,
      results: enrichedResults,
      timing: computeGameTiming(game),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/leaderboard/:gameCode/export.csv', async (req, res) => {
  try {
    const raw = await repo.findGameByCode(req.params.gameCode);
    if (!raw) {
      res.status(404).send('Game not found');
      return;
    }
    const game = await syncGameExpirationIfNeeded(raw);
    const results = assignCompetitionRanks(await repo.listResultsByGame(game.id));

    const headers = [
      'Rank',
      'Participant Name',
      'Participant ID',
      'Game Name',
      'Accuracy (%)',
      'Completion Time (s)',
      'Score',
      'Pieces Placed',
      'Total Pieces',
      'Incorrect Placements',
      'Status',
      'Submitted At',
    ];

    const rows = results.map((r) => [
      r.rank,
      r.participantName,
      r.participantCode,
      game.title,
      r.accuracyPercentage,
      r.totalTimeSeconds.toFixed(2),
      r.score,
      r.placedPieces,
      r.totalPieces,
      r.incorrectPlacements,
      r.status,
      r.submittedAt,
    ]);

    const csv = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((row) => row.map(escapeCsvCell).join(',')),
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="puzzle-arena-${game.gameCode.toLowerCase()}-results.csv"`
    );
    res.send(csv);
  } catch (err) {
    res.status(500).send((err as Error).message);
  }
});

router.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

export default router;
