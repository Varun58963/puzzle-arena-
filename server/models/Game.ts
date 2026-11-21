import mongoose, { Schema, Document, Types } from 'mongoose';
import type { PuzzleDifficulty } from './Puzzle.ts';

export type GameStatus = 'draft' | 'waiting' | 'active' | 'paused' | 'completed' | 'cancelled';

export interface ScoringSettings {
  baseScore: number;
  speedBonusMax: number;
  penaltyEnabled: boolean;
  penaltyPoints: number;
}

export interface IGame extends Document {
  title: string;
  gameCode: string;
  puzzleId: Types.ObjectId;
  difficulty: PuzzleDifficulty;
  durationSeconds: number;
  penaltyEnabled: boolean;
  penaltyPoints: number;
  scoringSettings: ScoringSettings;
  status: GameStatus;
  seed: number;
  startedAt: Date | null;
  pausedAt: Date | null;
  accumulatedPausedMs: number;
  endedAt: Date | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
}

const GameSchema = new Schema<IGame>(
  {
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    gameCode: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
    puzzleId: { type: Schema.Types.ObjectId, ref: 'Puzzle', required: true, index: true },
    difficulty: { type: Number, enum: [4, 9, 16, 25, 36], required: true, default: 9 },
    durationSeconds: { type: Number, required: true, min: 15, max: 1800, default: 60 },
    penaltyEnabled: { type: Boolean, default: false },
    penaltyPoints: { type: Number, min: 0, max: 500, default: 25 },
    scoringSettings: {
      baseScore: { type: Number, min: 100, max: 5000, default: 1000 },
      speedBonusMax: { type: Number, min: 0, max: 3000, default: 500 },
      penaltyEnabled: { type: Boolean, default: false },
      penaltyPoints: { type: Number, min: 0, max: 500, default: 25 },
    },
    status: {
      type: String,
      enum: ['draft', 'waiting', 'active', 'paused', 'completed', 'cancelled'],
      default: 'waiting',
      index: true,
    },
    seed: { type: Number, required: true },
    startedAt: { type: Date, default: null },
    pausedAt: { type: Date, default: null },
    accumulatedPausedMs: { type: Number, default: 0 },
    endedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

GameSchema.index({ createdAt: -1 });

export const GameModel = mongoose.models.Game || mongoose.model<IGame>('Game', GameSchema);
