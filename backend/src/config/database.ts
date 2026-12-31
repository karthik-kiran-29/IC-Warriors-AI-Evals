import mongoose from 'mongoose';
import { getLogger } from './logger.js';

export async function connectDatabase(uri: string): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(uri, {
    autoIndex: true,
    serverSelectionTimeoutMS: 10000,
  });
  getLogger().info({ dbName: conn.connection.name }, 'Connected to MongoDB');
  return conn;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    getLogger().info('Disconnected from MongoDB');
  }
}

export async function syncAllIndexes(): Promise<void> {
  await Promise.all(
    Object.values(mongoose.connection.models).map((model) => model.syncIndexes())
  );
}
