import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { connectDatabase } from './server/db.ts';
import { seedInitialPuzzlesIfEmpty } from './server/seed.ts';
import apiRouter from './server/routes/api.ts';
import { uploadsDir } from './server/utils/cloudinary.ts';
import { verifyAdminToken, verifyParticipantToken } from './server/middleware/auth.ts';
import { repo } from './server/repository.ts';
import { computeGameTiming } from './server/utils/scoring.ts';
import {
  broadcastAdminUpdate,
  setSocketServer,
  startExpirationSweep,
  syncGameExpirationIfNeeded,
} from './server/services/gameCoordinator.ts';

async function bootstrap(): Promise<void> {
  await connectDatabase();
  await seedInitialPuzzlesIfEmpty();

  const app = express();
  const server = http.createServer(app);

  const allowedOrigin = process.env.APP_URL || '*';
  const io = new SocketIOServer(server, {
    cors: { origin: allowedOrigin, methods: ['GET', 'POST', 'PATCH', 'DELETE'] },
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  setSocketServer(io);

  io.on('connection', (socket) => {
    socket.on('join:game', async (payload: { gameCode?: string; token?: string }) => {
      try {
        if (!payload?.gameCode) return;
        const cleanCode = payload.gameCode.trim().toUpperCase();
        socket.join(`game:${cleanCode}`);
        const raw = await repo.findGameByCode(cleanCode);
        if (raw) {
          const game = await syncGameExpirationIfNeeded(raw);
          socket.emit('game:state', {
            game,
            timing: computeGameTiming(game),
            serverNow: Date.now(),
          });
        }
      } catch {
        // ignore malformed join
      }
    });

    socket.on('join:admin', async (payload: { gameId?: string; token?: string }) => {
      try {
        if (!payload?.gameId || !payload?.token) return;
        const decoded = verifyAdminToken(payload.token);
        if (!decoded?.adminId) return;
        const admin = await repo.findAdminById(decoded.adminId);
        if (!admin || !admin.isActive) return;
        if (admin.role !== 'organizer' && admin.role !== 'superadmin') return;
        socket.join(`admin:${payload.gameId}`);
        await broadcastAdminUpdate(payload.gameId);
      } catch {
        // unauthorized or invalid
      }
    });

    socket.on('join:admin-scoreboard', async (payload: { token?: string }) => {
      try {
        if (!payload?.token) return;
        const decoded = verifyAdminToken(payload.token);
        if (!decoded?.adminId) return;
        const admin = await repo.findAdminById(decoded.adminId);
        if (!admin || !admin.isActive) return;
        if (admin.role !== 'organizer' && admin.role !== 'superadmin') return;
        socket.join('admin:scoreboard');
      } catch {
        // unauthorized or invalid
      }
    });

    socket.on('join:leaderboard', async (payload: { gameCode?: string }) => {
      try {
        if (!payload?.gameCode) return;
        const cleanCode = payload.gameCode.trim().toUpperCase();
        socket.join(`leaderboard:${cleanCode}`);
        const raw = await repo.findGameByCode(cleanCode);
        if (raw) {
          const game = await syncGameExpirationIfNeeded(raw);
          const results = await repo.listResultsByGame(game.id);
          socket.emit('leaderboard:update', { results });
        }
      } catch {
        // ignore
      }
    });

    socket.on(
      'play:progress',
      async (payload: { token?: string; placedPieces?: number; incorrectPlacements?: number }) => {
        try {
          if (!payload?.token) return;
          const decoded = verifyParticipantToken(payload.token);
          const rawGame = await repo.findGameById(decoded.gameId);
          if (!rawGame) return;
          const game = await syncGameExpirationIfNeeded(rawGame);
          if (game.status !== 'active') return;
          const session = await repo.findSession(game.id, decoded.participantId);
          if (!session || session.status !== 'playing') return;

          const safePlaced = Math.max(
            session.placedPieces,
            Math.min(session.totalPieces, Number(payload.placedPieces ?? session.placedPieces))
          );
          const safeIncorrect = Math.max(
            session.incorrectPlacements,
            Number(payload.incorrectPlacements ?? session.incorrectPlacements)
          );

          await repo.updateSession(session.id, {
            placedPieces: safePlaced,
            incorrectPlacements: safeIncorrect,
            lastProgressAt: new Date().toISOString(),
          });
          await broadcastAdminUpdate(game.id);
        } catch {
          // ignore invalid socket progress
        }
      }
    );
  });

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-participant-token'
    );
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use('/uploads', express.static(uploadsDir));
  app.use('/api', apiRouter);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  startExpirationSweep();

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`[Puzzle Arena] Server listening on http://localhost:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[Puzzle Arena] Fatal startup error:', err);
  process.exit(1);
});
