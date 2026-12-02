/* eslint-disable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument -- bun:sqlite types are not resolvable by oxlint */
import { Database } from "bun:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { schema } from "./schema";

const dbPath =
	process.env.DATABASE_URL?.replace("file:", "") ??
	path.join(process.cwd(), "data", "openfit.db");

// Lazy initialization for the database connection
let _sqlite: Database | undefined;
let _db: BunSQLiteDatabase<typeof schema> | undefined;
let _shutdownRegistered = false;

export function closeDb(): void {
	if (_shutdownRegistered) {
		process.off("beforeExit", closeDb);
		process.off("exit", closeDb);
		_shutdownRegistered = false;
	}
	const sqlite = _sqlite;
	_sqlite = undefined;
	_db = undefined;
	if (!sqlite) {
		return;
	}
	try {
		sqlite.close();
	} catch {
		// Ignore errors when closing an already-closed connection during exit
	}
}

function registerShutdownHooks(): void {
	if (_shutdownRegistered) {
		return;
	}
	_shutdownRegistered = true;
	process.once("beforeExit", closeDb);
	process.once("exit", closeDb);
}

function getDb(): BunSQLiteDatabase<typeof schema> {
	if (!_db) {
		// Ensure the database directory exists
		const dbDir = path.dirname(dbPath);
		if (!fs.existsSync(dbDir)) {
			fs.mkdirSync(dbDir, { recursive: true });
		}
		const sqlite = new Database(dbPath);
		try {
			sqlite.exec("PRAGMA journal_mode = WAL");
			sqlite.exec("PRAGMA foreign_keys = ON");
			sqlite.exec("PRAGMA busy_timeout = 5000"); // Wait up to 5 seconds if database is locked
		} catch (error) {
			sqlite.close();
			throw error;
		}
		_sqlite = sqlite;
		_db = drizzle(sqlite, { schema });
		registerShutdownHooks();
	}
	return _db;
}
/* eslint-enable @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */

// Export a proxy that lazily initializes the database
export const db = new Proxy({} as BunSQLiteDatabase<typeof schema>, {
	get(_: BunSQLiteDatabase<typeof schema>, prop: string | symbol): unknown {
		return (getDb() as unknown as Record<string | symbol, unknown>)[prop];
	},
});

export type { BunSQLiteDatabase as Database };
