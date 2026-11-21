import mongoose, { Schema, Document, Types } from 'mongoose';

export type PuzzleDifficulty = 4 | 9 | 16 | 25 | 36;

export interface IPuzzle extends Document {
  title: string;
  category: string;
  imageUrl: string;
  imagePublicId?: string;
  storageProvider: 'cloudinary' | 'local' | 'builtin';
  defaultDifficulty: PuzzleDifficulty;
  rows: number;
  columns: number;
  defaultDurationSeconds: number;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
}

const PuzzleSchema = new Schema<IPuzzle>(
  {
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    category: { type: String, default: 'IT Logo', trim: true, maxlength: 60 },
    imageUrl: { type: String, required: true, trim: true },
    imagePublicId: { type: String, default: '' },
    storageProvider: { type: String, enum: ['cloudinary', 'local', 'builtin'], default: 'local' },
    defaultDifficulty: { type: Number, enum: [4, 9, 16, 25, 36], default: 9 },
    rows: { type: Number, min: 2, max: 6, default: 3 },
    columns: { type: Number, min: 2, max: 6, default: 3 },
    defaultDurationSeconds: { type: Number, required: true, min: 15, max: 1800, default: 60 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

PuzzleSchema.index({ createdAt: -1 });

export const PuzzleModel = mongoose.models.Puzzle || mongoose.model<IPuzzle>('Puzzle', PuzzleSchema);
