import mongoose, { Schema, Document, Types } from 'mongoose';

export type ResultStatus = 'completed' | 'submitted' | 'timed_out' | 'ended';

export interface IResult extends Document {
  gameId: Types.ObjectId;
  puzzleId: Types.ObjectId | null;
  participantId: Types.ObjectId;
  sessionId: Types.ObjectId;
  participantName: string;
  participantCode: string;
  score: number;
  baseScore: number;
  timeBonus: number;
  penaltyDeducted: number;
  startedAt: Date;
  completedAt: Date;
  completionTimeMs: number;
  totalTimeSeconds: number;
  totalPieces: number;
  placedPieces: number;
  correctElements: number;
  totalElements: number;
  accuracyPercentage: number;
  incorrectPlacements: number;
  status: ResultStatus;
  submittedAt: Date;
}

const ResultSchema = new Schema<IResult>(
  {
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
    puzzleId: { type: Schema.Types.ObjectId, ref: 'Puzzle', default: null, index: true },
    participantId: { type: Schema.Types.ObjectId, ref: 'Participant', required: true, index: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'GameSession', required: true, unique: true },
    participantName: { type: String, required: true, trim: true },
    participantCode: { type: String, required: true, trim: true, uppercase: true },
    score: { type: Number, required: true, min: 0 },
    baseScore: { type: Number, required: true, min: 0 },
    timeBonus: { type: Number, required: true, min: 0 },
    penaltyDeducted: { type: Number, required: true, min: 0 },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, required: true },
    completionTimeMs: { type: Number, required: true, min: 0 },
    totalTimeSeconds: { type: Number, required: true, min: 0 },
    totalPieces: { type: Number, required: true, min: 4 },
    placedPieces: { type: Number, required: true, min: 0 },
    correctElements: { type: Number, required: true, min: 0 },
    totalElements: { type: Number, required: true, min: 4 },
    accuracyPercentage: { type: Number, required: true, min: 0, max: 100 },
    incorrectPlacements: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['completed', 'submitted', 'timed_out', 'ended'],
      required: true,
    },
    submittedAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

ResultSchema.index({ gameId: 1, participantId: 1, submittedAt: -1 });
ResultSchema.index({ accuracyPercentage: -1, completionTimeMs: 1, submittedAt: 1 });
ResultSchema.index({ gameId: 1, accuracyPercentage: -1, completionTimeMs: 1, submittedAt: 1 });

export const ResultModel = mongoose.models.Result || mongoose.model<IResult>('Result', ResultSchema);
