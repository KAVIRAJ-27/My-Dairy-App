export interface SqliteDatabaseHandle {
  runAsync: (source: string, ...params: (string | number | null)[]) => Promise<{ changes: number }>;
  getAllAsync: <T>(source: string, ...params: (string | number | null)[]) => Promise<T[]>;
  getFirstAsync: <T>(source: string, ...params: (string | number | null)[]) => Promise<T | null>;
  execAsync: (source: string) => Promise<void>;
  withTransactionAsync: (task: () => Promise<void>) => Promise<void>;
}

export async function openDatabaseHandle(_name: string): Promise<SqliteDatabaseHandle> {
  throw new Error('Native SQLite is unavailable on web.');
}
