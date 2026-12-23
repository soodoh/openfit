import { readdirSync, readFileSync } from "node:fs";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import {
	createTableRelationsHelpers,
	extractTablesRelationalConfig,
} from "drizzle-orm";
import {
	BetterSQLiteSession,
	BetterSQLiteTransaction,
} from "drizzle-orm/better-sqlite3/session";
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { BaseSQLiteDatabase, SQLiteSyncDialect } from "drizzle-orm/sqlite-core";
import { schema } from "@/db/schema";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);

type AppDatabase = BunSQLiteDatabase<typeof schema>;

export type TestDatabase = {
	/** Drizzle client over the migrated database, shaped like the app's `db`. */
	db: AppDatabase;
	/** The underlying connection, for raw SQL assertions and cleanup. */
	sqlite: DatabaseSync;
	/** Delete every row (migrations are kept), so tests can start from empty tables. */
	reset: () => void;
	close: () => void;
};

/** The part of a better-sqlite3 client that Drizzle's session calls. */
function createClient(sqlite: DatabaseSync) {
	return {
		prepare(sql: string) {
			const statement = sqlite.prepare(sql);
			const client = {
				run: (...params: SQLInputValue[]) => statement.run(...params),
				get: (...params: SQLInputValue[]) => statement.get(...params),
				all: (...params: SQLInputValue[]) => statement.all(...params),
				raw: () => {
					statement.setReturnArrays(true);
					return client;
				},
			};
			return client;
		},
	};
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
	return typeof (value as PromiseLike<unknown> | null)?.then === "function";
}

/**
 * A synchronous Drizzle client, like the production Bun one. It uses Drizzle's
 * better-sqlite3 session over `node:sqlite`; that driver's own entry point
 * can't be imported because the better-sqlite3 package isn't installed.
 */
function createDrizzle(sqlite: DatabaseSync): AppDatabase {
	const { tables, tableNamesMap } = extractTablesRelationalConfig<
		AppDatabase["_"]["schema"] & {}
	>(schema, createTableRelationsHelpers);
	const relationalSchema = {
		fullSchema: schema,
		schema: tables,
		tableNamesMap,
	};
	const dialect = new SQLiteSyncDialect();
	const session = new BetterSQLiteSession<typeof schema, typeof tables>(
		createClient(sqlite),
		dialect,
		relationalSchema,
	);
	const db = new BaseSQLiteDatabase(
		"sync",
		dialect,
		session,
		relationalSchema,
	) as AppDatabase;

	let transactionDepth = 0;
	/**
	 * A synchronous callback commits or rolls back before this returns, as in
	 * production. An async callback keeps the transaction open until its promise
	 * settles, which production does NOT do: Bun commits at the first `await`.
	 * That emulation is only here for the exercise catalog and data import, which
	 * still pass async callbacks. Use `runTransaction` for anything new.
	 */
	const runTransaction: AppDatabase["transaction"] = (callback, config) => {
		const depth = transactionDepth;
		const savepoint = `sp_${depth}`;
		const rollback = () => {
			if (!sqlite.isTransaction) {
				return;
			}
			if (depth === 0) {
				sqlite.exec("ROLLBACK");
			} else {
				sqlite.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
				sqlite.exec(`RELEASE SAVEPOINT ${savepoint}`);
			}
		};
		const commit = () => {
			if (!sqlite.isTransaction) {
				return;
			}
			try {
				sqlite.exec(depth === 0 ? "COMMIT" : `RELEASE SAVEPOINT ${savepoint}`);
			} catch (error) {
				rollback();
				throw error;
			}
		};

		const tx = new BetterSQLiteTransaction(
			"sync",
			dialect,
			session,
			relationalSchema,
		) as unknown as Parameters<typeof callback>[0];
		tx.transaction = runTransaction;

		if (depth === 0) {
			sqlite.exec(
				config?.behavior ? `BEGIN ${config.behavior.toUpperCase()}` : "BEGIN",
			);
		} else {
			sqlite.exec(`SAVEPOINT ${savepoint}`);
		}
		transactionDepth += 1;

		let result: ReturnType<typeof callback>;
		try {
			result = callback(tx);
		} catch (error) {
			transactionDepth -= 1;
			rollback();
			throw error;
		}
		if (isPromiseLike(result)) {
			return Promise.resolve(result).then(
				(value) => {
					transactionDepth -= 1;
					commit();
					return value;
				},
				(error) => {
					transactionDepth -= 1;
					rollback();
					throw error;
				},
			) as unknown as typeof result;
		}
		transactionDepth -= 1;
		commit();
		return result;
	};

	db.transaction = runTransaction;
	return db;
}

/**
 * A fresh in-memory SQLite database with every production migration applied.
 * Route and adapter tests use it behind `vi.mock("@/db", ...)` instead of
 * mocking Drizzle. Build it inside the mock factory: `vi.mock` is hoisted, so
 * import this module there with `await import("@/test/test-db")`.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
	const { DatabaseSync } = await import("node:sqlite");
	const sqlite = new DatabaseSync(":memory:");
	for (const name of readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql"))
		.sort()) {
		sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	}
	sqlite.exec("PRAGMA foreign_keys=ON");
	return {
		db: createDrizzle(sqlite),
		sqlite,
		reset: () => {
			sqlite.exec("PRAGMA foreign_keys=OFF");
			const tables = sqlite
				.prepare(
					"select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name != '__drizzle_migrations'",
				)
				.all() as Array<{ name: string }>;
			for (const { name } of tables) {
				sqlite.exec(`delete from "${name}"`);
			}
			sqlite.exec("PRAGMA foreign_keys=ON");
		},
		close: () => sqlite.close(),
	};
}
