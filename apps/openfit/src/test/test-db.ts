import { readdirSync, readFileSync } from "node:fs";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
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
	return drizzle(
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
