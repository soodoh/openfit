import { readdirSync, readFileSync } from "node:fs";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { schema } from "@/db/schema";

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);

export type TestDatabase = {
	/** Drizzle client over the migrated database, shaped like the app's `db`. */
	db: ReturnType<typeof createDrizzle>;
	/** The underlying connection, for raw SQL assertions and cleanup. */
	sqlite: DatabaseSync;
	/** Delete every row (migrations are kept), so tests can start from empty tables. */
	reset: () => void;
	close: () => void;
};

function createDrizzle(sqlite: DatabaseSync) {
	const db = drizzle(
		async (sql, params, method) => {
			const statement = sqlite.prepare(sql);
			const values = params as SQLInputValue[];
			if (method === "run") {
				statement.run(...values);
				return { rows: [] };
			}
			statement.setReturnArrays(true);
			const rows =
				method === "get" ? statement.get(...values) : statement.all(...values);
			return { rows: rows as unknown as unknown[] };
		},
		{ schema },
	);

	let transactionDepth = 0;
	const runTransaction: typeof db.transaction = async (callback, config) => {
		const depth = transactionDepth;
		transactionDepth += 1;
		const savepoint = `sp_${depth}`;
		if (depth === 0) {
			sqlite.exec(
				config?.behavior ? `BEGIN ${config.behavior.toUpperCase()}` : "BEGIN",
			);
		} else {
			sqlite.exec(`SAVEPOINT ${savepoint}`);
		}
		const tx = Object.create(db, {
			rollback: {
				value: () => {
					throw new TransactionRollbackError();
				},
			},
		}) as Parameters<typeof callback>[0];
		try {
			const result = await callback(tx);
			if (sqlite.isTransaction) {
				if (depth === 0) {
					sqlite.exec("COMMIT");
				} else {
					sqlite.exec(`RELEASE SAVEPOINT ${savepoint}`);
				}
			}
			return result;
		} catch (error) {
			if (sqlite.isTransaction) {
				if (depth === 0) {
					sqlite.exec("ROLLBACK");
				} else {
					sqlite.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
					sqlite.exec(`RELEASE SAVEPOINT ${savepoint}`);
				}
			}
			throw error;
		} finally {
			transactionDepth -= 1;
		}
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
