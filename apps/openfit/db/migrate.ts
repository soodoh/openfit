import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { db } from "./index";

/** The migrations next to this file; bundles pass their own folder. */
export const DEFAULT_MIGRATIONS_FOLDER = path.join(
	fileURLToPath(new URL(".", import.meta.url)),
	"migrations",
);

export function runMigrations(
	migrationsFolder: string = DEFAULT_MIGRATIONS_FOLDER,
): void {
	console.log("Running migrations...");
	migrate(db, { migrationsFolder });
	console.log("Migrations completed successfully!");
}

if (import.meta.main) {
	runMigrations();
}
