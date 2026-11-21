import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';

export type DbMode = 'mongodb' | 'memory-mongo' | 'local-file';

export const dbState: {
  mode: DbMode;
  uri: string | null;
  connected: boolean;
} = {
  mode: 'local-file',
  uri: null,
  connected: false,
};

let memoryServerInstance: { stop: () => Promise<boolean> } | null = null;

async function dropLegacyUniqueAttemptIndexes(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) return;
  for (const collName of ['results', 'gamesessions']) {
    try {
      const coll = db.collection(collName);
      const indexes = await coll.indexes();
      for (const idx of indexes) {
        if (idx.name === 'gameId_1_participantId_1' && idx.unique) {
          await coll.dropIndex('gameId_1_participantId_1');
        }
      }
    } catch {
      // ignore if collection doesn't exist yet
    }
  }
}

export async function connectDatabase(): Promise<DbMode> {
  const envUri = process.env.MONGODB_URI?.trim();

  if (envUri) {
    try {
      await mongoose.connect(envUri, { serverSelectionTimeoutMS: 5000 });
      dbState.mode = 'mongodb';
      dbState.uri = envUri;
      dbState.connected = true;
      await dropLegacyUniqueAttemptIndexes();
      console.log('[DB] Connected to configured MONGODB_URI');
      return 'mongodb';
    } catch (err) {
      console.warn('[DB] Failed to connect to MONGODB_URI, trying fallback:', (err as Error).message);
    }
  }

  // Try default local MongoDB daemon quickly
  try {
    const localUri = 'mongodb://127.0.0.1:27017/puzzle-arena';
    await mongoose.connect(localUri, { serverSelectionTimeoutMS: 1200 });
    dbState.mode = 'mongodb';
    dbState.uri = localUri;
    dbState.connected = true;
    await dropLegacyUniqueAttemptIndexes();
    console.log('[DB] Connected to local MongoDB at 127.0.0.1:27017');
    return 'mongodb';
  } catch {
    await mongoose.disconnect().catch(() => {});
  }

  // Try mongodb-memory-server with persistent wiredTiger directory if possible
  try {
    const dataDir = path.resolve(process.cwd(), '.data', 'mongo');
    fs.mkdirSync(dataDir, { recursive: true });

    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const createPromise = MongoMemoryServer.create({
      instance: {
        dbPath: dataDir,
        storageEngine: 'wiredTiger',
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('MongoMemoryServer startup timeout')), 12000)
    );

    const mongod = await Promise.race([createPromise, timeoutPromise]);
    memoryServerInstance = mongod;
    const memUri = mongod.getUri('puzzle-arena');
    await mongoose.connect(memUri, { serverSelectionTimeoutMS: 5000 });
    dbState.mode = 'memory-mongo';
    dbState.uri = memUri;
    dbState.connected = true;
    await dropLegacyUniqueAttemptIndexes();
    console.log('[DB] Connected to embedded MongoDB (wiredTiger persisted in .data/mongo)');
    return 'memory-mongo';
  } catch (err) {
    console.warn(
      '[DB] Embedded MongoDB unavailable in this environment, using persistent local JSON store (.data/puzzle-arena-db.json):',
      (err as Error).message
    );
    await mongoose.disconnect().catch(() => {});
    dbState.mode = 'local-file';
    dbState.uri = null;
    dbState.connected = true;
    return 'local-file';
  }
}

export function isMongoMode(): boolean {
  return (dbState.mode === 'mongodb' || dbState.mode === 'memory-mongo') && mongoose.connection.readyState === 1;
}

export async function closeDatabase(): Promise<void> {
  await mongoose.disconnect().catch(() => {});
  if (memoryServerInstance) {
    await memoryServerInstance.stop().catch(() => {});
    memoryServerInstance = null;
  }
}
