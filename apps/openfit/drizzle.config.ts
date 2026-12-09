import { defineConfig } from "drizzle-kit";

// drizzle-kit (generate, studio) runs outside the app, so it resolves the
// database the way src/lib/config.ts does: OPENFIT_DATA_DIR, then the
// deprecated DATABASE_URL, then ./data.
const databaseUrl = process.env.OPENFIT_DATA_DIR
	? `file:${process.env.OPENFIT_DATA_DIR}/openfit.db`
	: (process.env.DATABASE_URL ?? "file:./data/openfit.db");

export default defineConfig({
	schema: "./db/schema/*.ts",
	out: "./db/migrations",
	dialect: "sqlite",
	dbCredentials: {
		url: databaseUrl,
	},
});
