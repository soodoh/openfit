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

export type TestDatabaseOptions = {
	/**
	 * Set to false to commit as soon as a callback returns, as production does,
	 * so a rollback test fails if the code it covers passes an async callback.
	 */
	emulateAsyncTransactions?: boolean;
};

export type TestDatabase = {
	/** Drizzle client over the migrated database, shaped like the app's `db`. */
	db: AppDatabase;
	/** The underlying connection, for raw SQL assertions and cleanup. */
	sqlite: DatabaseSync;
	/** Delete every row (migrations are kept), so tests can start from empty tables. */
	reset: () => void;
	close: () => void;
};

/** Makes every query on `table` fail while `check` runs. */
export async function whileTableIsMissing(
	sqlite: DatabaseSync,
	table: string,
	check: () => Promise<void>,
): Promise<void> {
	sqlite.exec(`alter table "${table}" rename to "${table}_away"`);
	try {
		await check();
	} finally {
		sqlite.exec(`alter table "${table}_away" rename to "${table}"`);
	}
}

/** The part of a better-sqlite3 client that Drizzle's session calls. */
function createClient(sqlite: DatabaseSync) {
	return {
		prepare(sql: string) {
			const statement = sqlite.prepare(sql);
			const read =
				(method: "get" | "all", asArrays: boolean) =>
				(...params: SQLInputValue[]) => {
					statement.setReturnArrays(asArrays);
					return statement[method](...params);
				};
			return {
				run: (...params: SQLInputValue[]) => statement.run(...params),
				// An array, unlike better-sqlite3, because Bun's `db.get(sql)` gives one.
				get: read("get", true),
				all: read("all", false),
				raw: () => ({ get: read("get", true), all: read("all", true) }),
			};
		},
	};
}

/**
 * A synchronous Drizzle client, like the production Bun one. It uses Drizzle's
 * better-sqlite3 session over `node:sqlite`; that driver's own entry point
 * can't be imported because the better-sqlite3 package isn't installed.
 */
function createDrizzle(
	sqlite: DatabaseSync,
	{ emulateAsyncTransactions = true }: TestDatabaseOptions,
): AppDatabase {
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
	 * production. By default an async callback keeps the transaction open until its
	 * promise settles, which production does NOT do: Bun commits at the first
	 * `await`. That emulation is only here for callers that still pass async
	 * callbacks to `db.transaction`; `emulateAsyncTransactions: false` turns it
	 * off. New code uses `runTransaction` from `@/db/transaction`.
	 */
	const transaction: AppDatabase["transaction"] = (callback, config) => {
		const depth = transactionDepth;
		const savepoint = `sp_${depth}`;
		const rollback = () => {
			transactionDepth = depth;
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
			transactionDepth = depth;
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
		tx.transaction = transaction;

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
			rollback();
			throw error;
		}
		if (emulateAsyncTransactions && result instanceof Promise) {
			return result.then(
				(value) => {
					commit();
					return value;
				},
				(error) => {
					rollback();
					throw error;
				},
			) as unknown as typeof result;
		}
		commit();
		return result;
	};

	db.transaction = transaction;
	return db;
}

/**
 * A fresh in-memory SQLite database with every production migration applied.
 * Route and adapter tests use it behind `vi.mock("@/db", ...)` instead of
 * mocking Drizzle. Build it inside the mock factory: `vi.mock` is hoisted, so
 * import this module there with `await import("@/test/test-db")`.
 */
export async function createTestDatabase(
	options: TestDatabaseOptions = {},
): Promise<TestDatabase> {
	const { DatabaseSync } = await import("node:sqlite");
	const sqlite = new DatabaseSync(":memory:");
	for (const name of readdirSync(MIGRATIONS)
		.filter((name) => name.endsWith(".sql"))
		.sort()) {
		sqlite.exec(readFileSync(new URL(name, MIGRATIONS), "utf8"));
	}
	sqlite.exec("PRAGMA foreign_keys=ON");
	return {
		db: createDrizzle(sqlite, options),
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
