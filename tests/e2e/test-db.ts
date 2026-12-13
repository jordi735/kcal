import Database from 'better-sqlite3';
import { E2E_DATABASE_PATH } from './test-config';

// Synchronous setup and assertions against the running suite's database.
// Migration tests use their own isolated databases.
export function withTestDb<T>(work: (db: Database.Database) => T): T {
  const db = new Database(E2E_DATABASE_PATH, { fileMustExist: true });
  try {
    return work(db);
  } finally {
    db.close();
  }
}
