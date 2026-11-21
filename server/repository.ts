import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { isMongoMode } from './db.ts';
import { AdminModel } from './models/Admin.ts';
import { PuzzleModel, type PuzzleDifficulty } from './models/Puzzle.ts';
import { GameModel, type GameStatus, type ScoringSettings } from './models/Game.ts';
import { ParticipantModel, type ParticipantStatus } from './models/Participant.ts';
import { GameSessionModel, type SessionStatus } from './models/GameSession.ts';
import { ResultModel, type ResultStatus } from './models/Result.ts';

export interface AdminRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: 'organizer' | 'superadmin';
  isActive: boolean;
  createdAt: string;
}

export interface PuzzleRecord {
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
  createdBy?: string | null;
  createdAt: string;
}

export interface GameRecord {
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
  createdBy?: string | null;
  createdAt: string;
}

export interface ParticipantRecord {
  id: string;
  gameId: string;
  name: string;
  participantCode: string;
  status: ParticipantStatus;
  joinedAt: string;
  lastSeenAt: string;
}

export interface GameSessionRecord {
  id: string;
  gameId: string;
  participantId: string;
  status: SessionStatus;
  placedPieces: number;
  totalPieces: number;
  incorrectPlacements: number;
  pausedMsAtStart: number;
  startedAt: string | null;
  completedAt: string | null;
  lastProgressAt: string;
}

export interface ResultRecord {
  id: string;
  gameId: string;
  puzzleId: string | null;
  participantId: string;
  sessionId: string;
  participantName: string;
  participantCode: string;
  score: number;
  baseScore: number;
  timeBonus: number;
  penaltyDeducted: number;
  startedAt: string;
  completedAt: string;
  completionTimeMs: number;
  totalTimeSeconds: number;
  totalPieces: number;
  placedPieces: number;
  correctElements: number;
  totalElements: number;
  accuracyPercentage: number;
  incorrectPlacements: number;
  status: ResultStatus;
  submittedAt: string;
}

interface FallbackDbShape {
  admins: AdminRecord[];
  puzzles: PuzzleRecord[];
  games: GameRecord[];
  participants: ParticipantRecord[];
  gameSessions: GameSessionRecord[];
  results: ResultRecord[];
}

const FALLBACK_DB_PATH = path.resolve(process.cwd(), '.data', 'puzzle-arena-db.json');

function genId(): string {
  return new mongoose.Types.ObjectId().toHexString();
}

function toIso(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  return new Date(d).toISOString();
}

function readFallbackDb(): FallbackDbShape {
  try {
    if (fs.existsSync(FALLBACK_DB_PATH)) {
      const raw = fs.readFileSync(FALLBACK_DB_PATH, 'utf-8');
      return JSON.parse(raw) as FallbackDbShape;
    }
  } catch {
    // ignore corrupt read
  }
  return {
    admins: [],
    puzzles: [],
    games: [],
    participants: [],
    gameSessions: [],
    results: [],
  };
}

function writeFallbackDb(data: FallbackDbShape): void {
  fs.mkdirSync(path.dirname(FALLBACK_DB_PATH), { recursive: true });
  const tmpPath = `${FALLBACK_DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, FALLBACK_DB_PATH);
}

function normalizeGameStatus(status: string): GameStatus {
  if (status === 'ended') return 'completed';
  if (
    status === 'draft' ||
    status === 'waiting' ||
    status === 'active' ||
    status === 'paused' ||
    status === 'completed' ||
    status === 'cancelled'
  ) {
    return status;
  }
  return 'waiting';
}

function mapDoc<T>(doc: Record<string, unknown>): T {
  const obj = { ...doc };
  if (obj._id) {
    obj.id = String(obj._id);
    delete obj._id;
  }
  for (const key of ['puzzleId', 'gameId', 'participantId', 'sessionId', 'createdBy']) {
    if (obj[key] && typeof obj[key] === 'object' && !(obj[key] instanceof Date)) {
      obj[key] = String((obj[key] as { _id?: unknown })._id ?? obj[key]);
    } else if (obj[key]) {
      obj[key] = String(obj[key]);
    }
  }
  for (const key of [
    'createdAt',
    'startedAt',
    'pausedAt',
    'endedAt',
    'joinedAt',
    'lastSeenAt',
    'completedAt',
    'lastProgressAt',
    'submittedAt',
  ]) {
    if (obj[key] instanceof Date) {
      obj[key] = obj[key].toISOString();
    }
  }
  return obj as unknown as T;
}

function hydrateResult(r: ResultRecord): ResultRecord {
  const totalElements = r.totalElements ?? r.totalPieces ?? 9;
  const correctElements = r.correctElements ?? r.placedPieces ?? 0;
  const accuracyPercentage =
    r.accuracyPercentage ??
    (totalElements > 0 ? Math.round((correctElements / totalElements) * 10000) / 100 : 0);
  const totalTimeSeconds =
    r.totalTimeSeconds ?? Math.round((r.completionTimeMs / 1000) * 100) / 100;
  return {
    ...r,
    puzzleId: r.puzzleId ?? null,
    startedAt: r.startedAt || r.submittedAt,
    completedAt: r.completedAt || r.submittedAt,
    totalTimeSeconds,
    correctElements,
    totalElements,
    accuracyPercentage,
  };
}

export const repo = {
  // ---------------- ADMINS ----------------
  async countAdmins(): Promise<number> {
    if (isMongoMode()) {
      return AdminModel.countDocuments();
    }
    return readFallbackDb().admins.length;
  },

  async findAdminByEmail(email: string): Promise<AdminRecord | null> {
    const clean = email.trim().toLowerCase();
    if (isMongoMode()) {
      const doc = await AdminModel.findOne({ email: clean }).lean();
      if (!doc) return null;
      const mapped = mapDoc<AdminRecord>(doc as Record<string, unknown>);
      return { ...mapped, isActive: mapped.isActive ?? true };
    }
    const found = readFallbackDb().admins.find((a) => a.email === clean);
    return found ? { ...found, isActive: found.isActive ?? true } : null;
  },

  async findAdminById(id: string): Promise<AdminRecord | null> {
    if (isMongoMode()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await AdminModel.findById(id).lean();
      if (!doc) return null;
      const mapped = mapDoc<AdminRecord>(doc as Record<string, unknown>);
      return { ...mapped, isActive: mapped.isActive ?? true };
    }
    const found = readFallbackDb().admins.find((a) => a.id === id);
    return found ? { ...found, isActive: found.isActive ?? true } : null;
  },

  async createAdmin(data: {
    name: string;
    email: string;
    passwordHash: string;
    role: 'organizer' | 'superadmin';
  }): Promise<AdminRecord> {
    if (isMongoMode()) {
      const doc = await AdminModel.create({
        ...data,
        email: data.email.trim().toLowerCase(),
        isActive: true,
      });
      return mapDoc<AdminRecord>(doc.toObject());
    }
    const db = readFallbackDb();
    const record: AdminRecord = {
      id: genId(),
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      passwordHash: data.passwordHash,
      role: data.role,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.admins.push(record);
    writeFallbackDb(db);
    return record;
  },

  async updateAdminPassword(adminId: string, passwordHash: string): Promise<void> {
    if (isMongoMode()) {
      await AdminModel.findByIdAndUpdate(adminId, { passwordHash });
      return;
    }
    const db = readFallbackDb();
    const idx = db.admins.findIndex((a) => a.id === adminId);
    if (idx !== -1) {
      db.admins[idx].passwordHash = passwordHash;
      writeFallbackDb(db);
    }
  },

  // ---------------- PUZZLES ----------------
  async listPuzzles(): Promise<PuzzleRecord[]> {
    if (isMongoMode()) {
      const docs = await PuzzleModel.find().sort({ createdAt: -1 }).lean();
      return docs.map((d) => {
        const mapped = mapDoc<PuzzleRecord>(d as Record<string, unknown>);
        const side = Math.round(Math.sqrt(mapped.defaultDifficulty || 9));
        return { ...mapped, rows: mapped.rows || side, columns: mapped.columns || side };
      });
    }
    return [...readFallbackDb().puzzles]
      .map((p) => {
        const side = Math.round(Math.sqrt(p.defaultDifficulty || 9));
        return { ...p, rows: p.rows || side, columns: p.columns || side };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async findPuzzleById(id: string): Promise<PuzzleRecord | null> {
    if (isMongoMode()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await PuzzleModel.findById(id).lean();
      if (!doc) return null;
      const mapped = mapDoc<PuzzleRecord>(doc as Record<string, unknown>);
      const side = Math.round(Math.sqrt(mapped.defaultDifficulty || 9));
      return { ...mapped, rows: mapped.rows || side, columns: mapped.columns || side };
    }
    const found = readFallbackDb().puzzles.find((p) => p.id === id);
    if (!found) return null;
    const side = Math.round(Math.sqrt(found.defaultDifficulty || 9));
    return { ...found, rows: found.rows || side, columns: found.columns || side };
  },

  async createPuzzle(data: Omit<PuzzleRecord, 'id' | 'createdAt'>): Promise<PuzzleRecord> {
    if (isMongoMode()) {
      const doc = await PuzzleModel.create({
        ...data,
        createdBy:
          data.createdBy && mongoose.Types.ObjectId.isValid(data.createdBy) ? data.createdBy : null,
      });
      return mapDoc<PuzzleRecord>(doc.toObject());
    }
    const db = readFallbackDb();
    const record: PuzzleRecord = {
      ...data,
      id: genId(),
      createdAt: new Date().toISOString(),
    };
    db.puzzles.push(record);
    writeFallbackDb(db);
    return record;
  },

  async updatePuzzle(
    id: string,
    patch: Partial<Pick<PuzzleRecord, 'title' | 'category' | 'defaultDifficulty' | 'rows' | 'columns' | 'defaultDurationSeconds'>>
  ): Promise<PuzzleRecord | null> {
    if (isMongoMode()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await PuzzleModel.findByIdAndUpdate(id, patch, { new: true }).lean();
      return doc ? mapDoc<PuzzleRecord>(doc as Record<string, unknown>) : null;
    }
    const db = readFallbackDb();
    const idx = db.puzzles.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    db.puzzles[idx] = { ...db.puzzles[idx], ...patch };
    writeFallbackDb(db);
    return db.puzzles[idx];
  },

  async deletePuzzle(id: string): Promise<boolean> {
    if (isMongoMode()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const res = await PuzzleModel.findByIdAndDelete(id);
      return Boolean(res);
    }
    const db = readFallbackDb();
    const prev = db.puzzles.length;
    db.puzzles = db.puzzles.filter((p) => p.id !== id);
    if (db.puzzles.length !== prev) {
      writeFallbackDb(db);
      return true;
    }
    return false;
  },

  // ---------------- GAMES ----------------
  async listGames(): Promise<GameRecord[]> {
    const hydrate = (g: GameRecord): GameRecord => ({
      ...g,
      status: normalizeGameStatus(g.status),
      scoringSettings: g.scoringSettings || {
        baseScore: 1000,
        speedBonusMax: 500,
        penaltyEnabled: g.penaltyEnabled,
        penaltyPoints: g.penaltyPoints,
      },
    });
    if (isMongoMode()) {
      const docs = await GameModel.find().sort({ createdAt: -1 }).lean();
      return docs.map((d) => hydrate(mapDoc<GameRecord>(d as Record<string, unknown>)));
    }
    return [...readFallbackDb().games]
      .map(hydrate)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  async findGameById(id: string): Promise<GameRecord | null> {
    const hydrate = (g: GameRecord): GameRecord => ({
      ...g,
      status: normalizeGameStatus(g.status),
      scoringSettings: g.scoringSettings || {
        baseScore: 1000,
        speedBonusMax: 500,
        penaltyEnabled: g.penaltyEnabled,
        penaltyPoints: g.penaltyPoints,
      },
    });
    if (isMongoMode()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await GameModel.findById(id).lean();
      return doc ? hydrate(mapDoc<GameRecord>(doc as Record<string, unknown>)) : null;
    }
    const found = readFallbackDb().games.find((g) => g.id === id);
    return found ? hydrate(found) : null;
  },

  async findGameByCode(gameCode: string): Promise<GameRecord | null> {
    const clean = gameCode.trim().toUpperCase();
    const hydrate = (g: GameRecord): GameRecord => ({
      ...g,
      status: normalizeGameStatus(g.status),
      scoringSettings: g.scoringSettings || {
        baseScore: 1000,
        speedBonusMax: 500,
        penaltyEnabled: g.penaltyEnabled,
        penaltyPoints: g.penaltyPoints,
      },
    });
    if (isMongoMode()) {
      const doc = await GameModel.findOne({ gameCode: clean }).lean();
      return doc ? hydrate(mapDoc<GameRecord>(doc as Record<string, unknown>)) : null;
    }
    const found = readFallbackDb().games.find((g) => g.gameCode === clean);
    return found ? hydrate(found) : null;
  },

  async generateUniqueGameCode(): Promise<string> {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      const bytes = crypto.randomBytes(6);
      for (let i = 0; i < 6; i++) {
        code += chars[bytes[i] % chars.length];
      }
      const existing = await this.findGameByCode(code);
      if (!existing) return code;
    }
    return `PA${Date.now().toString(36).slice(-4).toUpperCase()}`;
  },

  async createGame(data: {
    title: string;
    gameCode: string;
    puzzleId: string;
    difficulty: PuzzleDifficulty;
    durationSeconds: number;
    penaltyEnabled: boolean;
    penaltyPoints: number;
    scoringSettings?: ScoringSettings;
    status?: GameStatus;
    createdBy?: string | null;
  }): Promise<GameRecord> {
    const seed = Math.floor(Math.random() * 1_000_000_000);
    const scoringSettings: ScoringSettings = data.scoringSettings || {
      baseScore: 1000,
      speedBonusMax: 500,
      penaltyEnabled: data.penaltyEnabled,
      penaltyPoints: data.penaltyPoints,
    };
    const initialStatus: GameStatus = data.status === 'draft' ? 'draft' : 'waiting';

    if (isMongoMode()) {
      const doc = await GameModel.create({
        ...data,
        gameCode: data.gameCode.toUpperCase(),
        scoringSettings,
        seed,
        status: initialStatus,
        startedAt: null,
        pausedAt: null,
        accumulatedPausedMs: 0,
        endedAt: null,
        createdBy:
          data.createdBy && mongoose.Types.ObjectId.isValid(data.createdBy) ? data.createdBy : null,
      });
      return mapDoc<GameRecord>(doc.toObject());
    }
    const db = readFallbackDb();
    const record: GameRecord = {
      id: genId(),
      title: data.title,
      gameCode: data.gameCode.toUpperCase(),
      puzzleId: data.puzzleId,
      difficulty: data.difficulty,
      durationSeconds: data.durationSeconds,
      penaltyEnabled: scoringSettings.penaltyEnabled,
      penaltyPoints: scoringSettings.penaltyPoints,
      scoringSettings,
      status: initialStatus,
      seed,
      startedAt: null,
      pausedAt: null,
      accumulatedPausedMs: 0,
      endedAt: null,
      createdBy: data.createdBy || null,
      createdAt: new Date().toISOString(),
    };
    db.games.push(record);
    writeFallbackDb(db);
    return record;
  },

  async updateGame(id: string, patch: Partial<GameRecord>): Promise<GameRecord | null> {
    if (isMongoMode()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await GameModel.findByIdAndUpdate(id, patch, { new: true }).lean();
      return doc ? mapDoc<GameRecord>(doc as Record<string, unknown>) : null;
    }
    const db = readFallbackDb();
    const idx = db.games.findIndex((g) => g.id === id);
    if (idx === -1) return null;
    db.games[idx] = { ...db.games[idx], ...patch };
    writeFallbackDb(db);
    return db.games[idx];
  },

  async deleteGameAndRelated(gameId: string): Promise<void> {
    if (isMongoMode()) {
      await Promise.all([
        GameModel.findByIdAndDelete(gameId),
        ParticipantModel.deleteMany({ gameId }),
        GameSessionModel.deleteMany({ gameId }),
        ResultModel.deleteMany({ gameId }),
      ]);
      return;
    }
    const db = readFallbackDb();
    db.games = db.games.filter((g) => g.id !== gameId);
    db.participants = db.participants.filter((p) => p.gameId !== gameId);
    db.gameSessions = db.gameSessions.filter((s) => s.gameId !== gameId);
    db.results = db.results.filter((r) => r.gameId !== gameId);
    writeFallbackDb(db);
  },

  // ---------------- PARTICIPANTS ----------------
  async findOrCreateParticipant(params: {
    gameId: string;
    name: string;
    participantCode: string;
  }): Promise<{ participant: ParticipantRecord; isRejoin: boolean; nameConflict: boolean }> {
    const cleanCode = params.participantCode.trim().toUpperCase();
    const cleanName = params.name.trim();
    const now = new Date();

    if (isMongoMode()) {
      const existing = await ParticipantModel.findOne({
        gameId: params.gameId,
        participantCode: cleanCode,
      });
      if (existing) {
        if (existing.name.trim().toLowerCase() !== cleanName.toLowerCase()) {
          return {
            participant: mapDoc<ParticipantRecord>(existing.toObject()),
            isRejoin: true,
            nameConflict: true,
          };
        }
        existing.lastSeenAt = now;
        await existing.save();
        return {
          participant: mapDoc<ParticipantRecord>(existing.toObject()),
          isRejoin: true,
          nameConflict: false,
        };
      }
      const created = await ParticipantModel.create({
        gameId: params.gameId,
        name: cleanName,
        participantCode: cleanCode,
        status: 'joined',
        joinedAt: now,
        lastSeenAt: now,
      });
      return {
        participant: mapDoc<ParticipantRecord>(created.toObject()),
        isRejoin: false,
        nameConflict: false,
      };
    }

    const db = readFallbackDb();
    const idx = db.participants.findIndex(
      (p) => p.gameId === params.gameId && p.participantCode === cleanCode
    );
    if (idx !== -1) {
      if (db.participants[idx].name.trim().toLowerCase() !== cleanName.toLowerCase()) {
        return {
          participant: db.participants[idx],
          isRejoin: true,
          nameConflict: true,
        };
      }
      db.participants[idx].lastSeenAt = now.toISOString();
      writeFallbackDb(db);
      return { participant: db.participants[idx], isRejoin: true, nameConflict: false };
    }
    const record: ParticipantRecord = {
      id: genId(),
      gameId: params.gameId,
      name: cleanName,
      participantCode: cleanCode,
      status: 'joined',
      joinedAt: now.toISOString(),
      lastSeenAt: now.toISOString(),
    };
    db.participants.push(record);
    writeFallbackDb(db);
    return { participant: record, isRejoin: false, nameConflict: false };
  },

  async updateParticipantStatus(participantId: string, status: ParticipantStatus): Promise<void> {
    if (isMongoMode()) {
      await ParticipantModel.findByIdAndUpdate(participantId, {
        status,
        lastSeenAt: new Date(),
      });
      return;
    }
    const db = readFallbackDb();
    const idx = db.participants.findIndex((p) => p.id === participantId);
    if (idx !== -1) {
      db.participants[idx].status = status;
      db.participants[idx].lastSeenAt = new Date().toISOString();
      writeFallbackDb(db);
    }
  },

  async findParticipantById(id: string): Promise<ParticipantRecord | null> {
    if (isMongoMode()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      const doc = await ParticipantModel.findById(id).lean();
      return doc ? mapDoc<ParticipantRecord>(doc as Record<string, unknown>) : null;
    }
    return readFallbackDb().participants.find((p) => p.id === id) || null;
  },

  async listParticipantsByGame(gameId: string): Promise<ParticipantRecord[]> {
    if (isMongoMode()) {
      const docs = await ParticipantModel.find({ gameId }).sort({ joinedAt: 1 }).lean();
      return docs.map((d) => mapDoc<ParticipantRecord>(d as Record<string, unknown>));
    }
    return readFallbackDb()
      .participants.filter((p) => p.gameId === gameId)
      .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  },

  async listAllParticipants(): Promise<ParticipantRecord[]> {
    if (isMongoMode()) {
      const docs = await ParticipantModel.find().sort({ joinedAt: -1 }).limit(500).lean();
      return docs.map((d) => mapDoc<ParticipantRecord>(d as Record<string, unknown>));
    }
    return [...readFallbackDb().participants]
      .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt))
      .slice(0, 500);
  },

  // ---------------- GAME SESSIONS ----------------
  async findOrCreateSession(params: {
    gameId: string;
    participantId: string;
    totalPieces: number;
    initialStatus: SessionStatus;
    startedAt: string | null;
    pausedMsAtStart?: number;
  }): Promise<GameSessionRecord> {
    if (isMongoMode()) {
      const existing = await GameSessionModel.findOne({
        gameId: params.gameId,
        participantId: params.participantId,
      })
        .sort({ lastProgressAt: -1 })
        .lean();
      if (existing) {
        const mapped = mapDoc<GameSessionRecord>(existing as Record<string, unknown>);
        return { ...mapped, pausedMsAtStart: mapped.pausedMsAtStart ?? 0 };
      }
      const created = await GameSessionModel.create({
        gameId: params.gameId,
        participantId: params.participantId,
        totalPieces: params.totalPieces,
        status: params.initialStatus,
        placedPieces: 0,
        incorrectPlacements: 0,
        pausedMsAtStart: params.pausedMsAtStart ?? 0,
        startedAt: params.startedAt ? new Date(params.startedAt) : null,
        completedAt: null,
        lastProgressAt: new Date(),
      });
      return mapDoc<GameSessionRecord>(created.toObject());
    }

    const db = readFallbackDb();
    const matches = db.gameSessions
      .filter((s) => s.gameId === params.gameId && s.participantId === params.participantId)
      .sort((a, b) => b.lastProgressAt.localeCompare(a.lastProgressAt));
    if (matches.length > 0) {
      return { ...matches[0], pausedMsAtStart: matches[0].pausedMsAtStart ?? 0 };
    }

    const record: GameSessionRecord = {
      id: genId(),
      gameId: params.gameId,
      participantId: params.participantId,
      status: params.initialStatus,
      placedPieces: 0,
      totalPieces: params.totalPieces,
      incorrectPlacements: 0,
      pausedMsAtStart: params.pausedMsAtStart ?? 0,
      startedAt: params.startedAt,
      completedAt: null,
      lastProgressAt: new Date().toISOString(),
    };
    db.gameSessions.push(record);
    writeFallbackDb(db);
    return record;
  },

  async findSession(gameId: string, participantId: string): Promise<GameSessionRecord | null> {
    if (isMongoMode()) {
      const doc = await GameSessionModel.findOne({ gameId, participantId })
        .sort({ lastProgressAt: -1 })
        .lean();
      if (!doc) return null;
      const mapped = mapDoc<GameSessionRecord>(doc as Record<string, unknown>);
      return { ...mapped, pausedMsAtStart: mapped.pausedMsAtStart ?? 0 };
    }
    const matches = readFallbackDb()
      .gameSessions.filter((s) => s.gameId === gameId && s.participantId === participantId)
      .sort((a, b) => b.lastProgressAt.localeCompare(a.lastProgressAt));
    return matches[0] ? { ...matches[0], pausedMsAtStart: matches[0].pausedMsAtStart ?? 0 } : null;
  },

  async listSessionsByGame(gameId: string): Promise<GameSessionRecord[]> {
    if (isMongoMode()) {
      const docs = await GameSessionModel.find({ gameId }).lean();
      return docs.map((d) => mapDoc<GameSessionRecord>(d as Record<string, unknown>));
    }
    return readFallbackDb().gameSessions.filter((s) => s.gameId === gameId);
  },

  async listAllSessions(): Promise<GameSessionRecord[]> {
    if (isMongoMode()) {
      const docs = await GameSessionModel.find().limit(500).lean();
      return docs.map((d) => mapDoc<GameSessionRecord>(d as Record<string, unknown>));
    }
    return readFallbackDb().gameSessions.slice(0, 500);
  },

  async updateSession(
    sessionId: string,
    patch: Partial<GameSessionRecord>
  ): Promise<GameSessionRecord | null> {
    if (isMongoMode()) {
      const doc = await GameSessionModel.findByIdAndUpdate(sessionId, patch, { new: true }).lean();
      return doc ? mapDoc<GameSessionRecord>(doc as Record<string, unknown>) : null;
    }
    const db = readFallbackDb();
    const idx = db.gameSessions.findIndex((s) => s.id === sessionId);
    if (idx === -1) return null;
    db.gameSessions[idx] = { ...db.gameSessions[idx], ...patch };
    writeFallbackDb(db);
    return db.gameSessions[idx];
  },

  async activateWaitingSessionsForGame(gameId: string, startedAtIso: string): Promise<void> {
    if (isMongoMode()) {
      await Promise.all([
        GameSessionModel.updateMany(
          { gameId, status: 'waiting' },
          { $set: { status: 'playing', startedAt: new Date(startedAtIso), pausedMsAtStart: 0 } }
        ),
        ParticipantModel.updateMany({ gameId, status: 'joined' }, { $set: { status: 'playing' } }),
      ]);
      return;
    }
    const db = readFallbackDb();
    let changed = false;
    for (const s of db.gameSessions) {
      if (s.gameId === gameId && s.status === 'waiting') {
        s.status = 'playing';
        s.startedAt = startedAtIso;
        s.pausedMsAtStart = 0;
        changed = true;
      }
    }
    for (const p of db.participants) {
      if (p.gameId === gameId && p.status === 'joined') {
        p.status = 'playing';
        changed = true;
      }
    }
    if (changed) writeFallbackDb(db);
  },

  // ---------------- RESULTS (NON-OVERWRITING ATTEMPTS) ----------------
  async createResult(data: Omit<ResultRecord, 'id' | 'submittedAt'>): Promise<ResultRecord> {
    const nowIso = new Date().toISOString();
    if (isMongoMode()) {
      const existing = await ResultModel.findOne({ sessionId: data.sessionId }).lean();
      if (existing) {
        return hydrateResult(mapDoc<ResultRecord>(existing as Record<string, unknown>));
      }
      const doc = await ResultModel.create({
        ...data,
        startedAt: new Date(data.startedAt),
        completedAt: new Date(data.completedAt),
        submittedAt: new Date(nowIso),
      });
      return hydrateResult(mapDoc<ResultRecord>(doc.toObject()));
    }
    const db = readFallbackDb();
    const existing = db.results.find((r) => r.sessionId === data.sessionId);
    if (existing) {
      return hydrateResult(existing);
    }
    const record: ResultRecord = {
      ...data,
      id: genId(),
      submittedAt: nowIso,
    };
    db.results.push(record);
    writeFallbackDb(db);
    return hydrateResult(record);
  },

  async findResultBySession(sessionId: string): Promise<ResultRecord | null> {
    if (isMongoMode()) {
      const doc = await ResultModel.findOne({ sessionId }).lean();
      return doc ? hydrateResult(mapDoc<ResultRecord>(doc as Record<string, unknown>)) : null;
    }
    const found = readFallbackDb().results.find((r) => r.sessionId === sessionId);
    return found ? hydrateResult(found) : null;
  },

  async findResultByParticipant(gameId: string, participantId: string): Promise<ResultRecord | null> {
    if (isMongoMode()) {
      const doc = await ResultModel.findOne({ gameId, participantId })
        .sort({ submittedAt: -1 })
        .lean();
      return doc ? hydrateResult(mapDoc<ResultRecord>(doc as Record<string, unknown>)) : null;
    }
    const matches = readFallbackDb()
      .results.filter((r) => r.gameId === gameId && r.participantId === participantId)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    return matches[0] ? hydrateResult(matches[0]) : null;
  },

  async listResultsByGame(gameId: string): Promise<ResultRecord[]> {
    if (isMongoMode()) {
      const docs = await ResultModel.find({ gameId })
        .sort({ accuracyPercentage: -1, completionTimeMs: 1, submittedAt: 1 })
        .lean();
      return docs.map((d) => hydrateResult(mapDoc<ResultRecord>(d as Record<string, unknown>)));
    }
    return readFallbackDb()
      .results.filter((r) => r.gameId === gameId)
      .map(hydrateResult)
      .sort((a, b) => {
        if (b.accuracyPercentage !== a.accuracyPercentage) {
          return b.accuracyPercentage - a.accuracyPercentage;
        }
        if (a.completionTimeMs !== b.completionTimeMs) {
          return a.completionTimeMs - b.completionTimeMs;
        }
        return a.submittedAt.localeCompare(b.submittedAt);
      });
  },

  async listAllResults(): Promise<ResultRecord[]> {
    if (isMongoMode()) {
      const docs = await ResultModel.find()
        .sort({ accuracyPercentage: -1, completionTimeMs: 1, submittedAt: 1 })
        .limit(1000)
        .lean();
      return docs.map((d) => hydrateResult(mapDoc<ResultRecord>(d as Record<string, unknown>)));
    }
    return [...readFallbackDb().results]
      .map(hydrateResult)
      .sort((a, b) => {
        if (b.accuracyPercentage !== a.accuracyPercentage) {
          return b.accuracyPercentage - a.accuracyPercentage;
        }
        if (a.completionTimeMs !== b.completionTimeMs) {
          return a.completionTimeMs - b.completionTimeMs;
        }
        return a.submittedAt.localeCompare(b.submittedAt);
      })
      .slice(0, 1000);
  },

  async resetGameResults(gameId: string): Promise<void> {
    // Prepare the game for a fresh round/attempt while keeping prior completed Result attempts intact
    if (isMongoMode()) {
      await Promise.all([
        GameSessionModel.deleteMany({ gameId }),
        ParticipantModel.updateMany({ gameId }, { $set: { status: 'joined' } }),
      ]);
      return;
    }
    const db = readFallbackDb();
    db.gameSessions = db.gameSessions.filter((s) => s.gameId !== gameId);
    for (const p of db.participants) {
      if (p.gameId === gameId) p.status = 'joined';
    }
    writeFallbackDb(db);
  },

  async resetAllEventResults(): Promise<void> {
    if (isMongoMode()) {
      await Promise.all([
        ResultModel.deleteMany({}),
        GameSessionModel.deleteMany({}),
        ParticipantModel.deleteMany({}),
      ]);
      return;
    }
    const db = readFallbackDb();
    db.results = [];
    db.gameSessions = [];
    db.participants = [];
    writeFallbackDb(db);
  },
};

export { toIso };
