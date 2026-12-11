import type { SqliteDatabaseHandle } from '@/services/sqliteClient';

export async function openDatabaseHandle(_name: string): Promise<SqliteDatabaseHandle> {
  throw new Error('SQLite is only used on native platforms.');
}
