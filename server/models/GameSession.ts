import mongoose, { Schema, Document, Types } from 'mongoose';

export type SessionStatus = 'waiting' | 'playing' | 'completed' | 'timed_out' | 'ended';

export interface IGameSession extends Document {
  gameId: Types.ObjectId;
  participantId: Types.ObjectId;
  status: SessionStatus;
  placedPieces: number;
  totalPieces: number;
  incorrectPlacements: number;
  pausedMsAtStart: number;
  startedAt: Date | null;
  completedAt: Date | null;
  lastProgressAt: Date;
}

const GameSessionSchema = new Schema<IGameSession>(
  {
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
    participantId: { type: Schema.Types.ObjectId, ref: 'Participant', required: true, index: true },
    status: {
      type: String,
      enum: ['waiting', 'playing', 'completed', 'timed_out', 'ended'],
      default: 'waiting',
      index: true,
    },
    placedPieces: { type: Number, default: 0, min: 0 },
    totalPieces: { type: Number, required: true, min: 4 },
    incorrectPlacements: { type: Number, default: 0, min: 0 },
    pausedMsAtStart: { type: Number, default: 0, min: 0 },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    lastProgressAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

GameSessionSchema.index({ gameId: 1, participantId: 1, startedAt: -1 });

export const GameSessionModel =
  mongoose.models.GameSession || mongoose.model<IGameSession>('GameSession', GameSessionSchema);
