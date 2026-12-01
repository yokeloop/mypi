import Database from 'better-sqlite3';
import { chmodSync, mkdirSync, readFileSync, openSync, closeSync } from 'node:fs';
import { dirname } from 'node:path';
import { hostname } from 'node:os';

export const SCHEMA_VERSION = 18;

export function connect(filename: string, readonly: boolean, fileMustExist: boolean): Database.Database {
  const db = new Database(filename, { readonly, fileMustExist, timeout: 1000 });
  try {
    db.pragma('foreign_keys = ON');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function version(db: Database.Database): number {
  return db.pragma('user_version', { simple: true }) as number;
}

export function initializeDatabase(filename: string, createOnly = false): void {
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  // Interactive setup must not open/migrate a database created after its preview.
  if (createOnly) closeSync(openSync(filename, 'wx', 0o600));
  const db = connect(filename, false, false);
  try {
    const current = version(db);
    if (current > SCHEMA_VERSION) throw new Error('Database schema is newer than this application');
    // SQLite cannot change journal mode inside a transaction. Only explicit init/upgrade
    // switches mode; ordinary opens, including readonly reads, never configure it.
    if (db.pragma('journal_mode = WAL', { simple: true }) !== 'wal') throw new Error('Could not enable SQLite WAL');
    db.function('mypi_device', { deterministic: false }, () => hostname());
    db.transaction(() => {
      const current = version(db);
      if (current > SCHEMA_VERSION) throw new Error('Database schema is newer than this application');
      if (current === 0) {
        db.exec(readFileSync(new URL('./migrations/001-initial.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 1');
      }
      if (current < 2) {
        db.exec(readFileSync(new URL('./migrations/002-knowledge-journal.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 2');
      }
      if (current < 3) {
        db.exec(readFileSync(new URL('./migrations/003-work-chats.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 3');
      }
      if (current < 4) {
        db.exec(readFileSync(new URL('./migrations/004-work-chat-auth-pending.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 4');
      }
      if (current < 5) {
        db.exec(readFileSync(new URL('./migrations/005-work-chat-process-origin.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 5');
      }
      if (current < 6) {
        db.exec(readFileSync(new URL('./migrations/006-drop-work-chats.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 6');
      }
      if (current < 7) {
        db.exec(readFileSync(new URL('./migrations/007-rename-requests-tasks.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 7');
      }
      if (current < 8) {
        db.exec(readFileSync(new URL('./migrations/008-sessions-events.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 8');
      }
      if (current < 9) {
        db.exec(readFileSync(new URL('./migrations/009-milestone-events.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 9');
      }
      if (current < 10) {
        db.exec(readFileSync(new URL('./migrations/010-parent-messages.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 10');
      }
      if (current < 11) {
        db.exec(readFileSync(new URL('./migrations/011-artifact-version-refs.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 11');
      }
      if (current < 12) {
        db.exec(readFileSync(new URL('./migrations/012-project-repository.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 12');
      }
      if (current < 13) {
        db.exec(readFileSync(new URL('./migrations/013-task-parent.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 13');
      }
      if (current < 14) {
        db.exec(readFileSync(new URL('./migrations/014-org-sessions.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 14');
      }
      if (current < 15) {
        db.exec(readFileSync(new URL('./migrations/015-journal-event-types.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 15');
      }
      if (current < 16) {
        db.exec(readFileSync(new URL('./migrations/016-many-sessions.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 16');
      }
      if (current < 17) {
        db.exec(readFileSync(new URL('./migrations/017-event-claims.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 17');
      }
      if (current < 18) {
        db.exec(readFileSync(new URL('./migrations/018-journal-records.sql', import.meta.url), 'utf8'));
        db.pragma('user_version = 18');
      }
    }).immediate();
    chmodSync(filename, 0o600);
  } finally {
    db.close();
  }
}

export function openDatabase(filename: string, readonly = false): Database.Database {
  const db = connect(filename, readonly, true);
  try {
    if (version(db) !== SCHEMA_VERSION) throw new Error('Run db init with a compatible application before use');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
