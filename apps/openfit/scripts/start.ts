// Production entry point (the container's CMD, bundled to scripts/start.js).
// Validates the configuration and data directory fail-closed, migrates and seeds
// the database, then starts the built Nitro server in this process.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { abortStartup, validateStartup } from "@/lib/startup";

const appRoot = fileURLToPath(new URL("..", import.meta.url));

try {
	validateStartup();
} catch (error) {
	abortStartup(error);
}

// Imported after validation: these modules read the configuration as they load.
const { runMigrations } = await import("@/db/migrate");
runMigrations(path.join(appRoot, "db", "migrations"));
const { seedDatabase } = await import("@/db/seed");
await seedDatabase();

const serverEntry = path.join(appRoot, ".output", "server", "index.mjs");
if (!existsSync(serverEntry)) {
	console.error(
		`[openfit] Built server not found at ${serverEntry}. Run \`bun run build\` first.`,
	);
	process.exit(1);
}
console.log("[openfit] Starting server...");
await import(pathToFileURL(serverEntry).href);
