import mongoose, { Schema, Document, Types } from 'mongoose';

export type ParticipantStatus = 'joined' | 'playing' | 'completed' | 'timed_out' | 'cancelled';

export interface IParticipant extends Document {
  gameId: Types.ObjectId;
  name: string;
  participantCode: string;
  status: ParticipantStatus;
  joinedAt: Date;
  lastSeenAt: Date;
}

const ParticipantSchema = new Schema<IParticipant>(
  {
    gameId: { type: Schema.Types.ObjectId, ref: 'Game', required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    participantCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    status: {
      type: String,
      enum: ['joined', 'playing', 'completed', 'timed_out', 'cancelled'],
      default: 'joined',
    },
    joinedAt: { type: Date, default: Date.now },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { versionKey: false }
);

ParticipantSchema.index({ gameId: 1, participantCode: 1 }, { unique: true });

export const ParticipantModel =
  mongoose.models.Participant || mongoose.model<IParticipant>('Participant', ParticipantSchema);
