import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolConfig } from 'pg';
import { relations } from '../db/relations.mts';
import { getConfig } from './config.mts';

const { db: databaseConfig } = await getConfig();
const databaseUrl = databaseConfig.url;
if (!databaseUrl) {
  throw new Error('DATABASE_URL ist nicht gesetzt. Bitte die lokale .env-Datei prüfen.');
}

const connection: PoolConfig = { connectionString: databaseUrl };
export const db = drizzle({ connection, relations });
