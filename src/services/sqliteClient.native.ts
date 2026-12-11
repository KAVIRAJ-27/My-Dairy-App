import * as SQLite from 'expo-sqlite';

import type { SqliteDatabaseHandle } from '@/services/sqliteClient';

export async function openDatabaseHandle(name: string): Promise<SqliteDatabaseHandle> {
  return SQLite.openDatabaseAsync(name);
}
