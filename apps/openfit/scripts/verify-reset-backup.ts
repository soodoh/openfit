/**
 * Checks the backup before the one-time reset against the real Bun SQLite
 * driver, which the Vitest suites can't load, with made-up migrations. In
 * `apps/openfit/`, run `bun run test:transactions`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { closeDb, db } from "@/db";
import { runMigrations } from "@/db/migrate";
import { listResetBackups, migrateWithResetBackup } from "@/db/reset-backup";
import { getStorageConfig } from "@/lib/config";

const RESET = 2000;
const root = fs.mkdtempSync(path.join(os.tmpdir(), "openfit-reset-backup-"));
process.env.OPENFIT_DATA_DIR = path.join(root, "data");
const { dataDir, databasePath, uploadsDir } = getStorageConfig();

function writeMigrations(name: string, migrations: Record<string, string>) {
	const folder = path.join(root, name);
	fs.mkdirSync(path.join(folder, "meta"), { recursive: true });
	const entries = Object.entries(migrations).map(([when, statement]) => {
		fs.writeFileSync(path.join(folder, `${when}.sql`), statement);
		return { tag: when, when: Number(when), breakpoints: true };
	});
	fs.writeFileSync(
		path.join(folder, "meta", "_journal.json"),
		JSON.stringify({ entries }),
	);
	return folder;
}

function savedWorkouts(): unknown[] {
	return db.values(sql`SELECT name FROM workouts`).flat();
}

function start(migrationsFolder: string): void {
	migrateWithResetBackup({
		db,
		dataDir,
		uploadsDir,
		resetMigration: RESET,
		migrate: () => runMigrations(migrationsFolder),
	});
}

try {
	const createWorkouts = "CREATE TABLE workouts (name text NOT NULL)";
	const oldVersion = writeMigrations("old", { 1000: createWorkouts });
	const newVersion = writeMigrations("new", {
		1000: createWorkouts,
		[RESET]: "DELETE FROM workouts",
	});

	runMigrations(oldVersion);
	db.run(sql`INSERT INTO workouts VALUES ('Leg day')`);
	fs.mkdirSync(uploadsDir);
	fs.writeFileSync(path.join(uploadsDir, "bench.jpg"), "bench");
	assert.ok(
		fs.statSync(`${databasePath}-wal`).size > 0,
		"the workout should still be in the write-ahead log",
	);

	// SQLite refuses to copy inside a transaction, which stands for any failure.
	assert.throws(
		// biome-ignore lint/plugin/no-unsafe-transaction: only there to make the copy fail
		() => db.transaction(() => start(newVersion)),
		/nothing was changed: cannot VACUUM from within a transaction/,
	);
	assert.deepEqual(savedWorkouts(), ["Leg day"]);
	assert.deepEqual(fs.readdirSync(uploadsDir), ["bench.jpg"]);
	assert.deepEqual(listResetBackups(dataDir), []);
	console.log("ok: a failed copy throws and changes nothing");

	start(newVersion);
	start(newVersion);
	assert.deepEqual(savedWorkouts(), []);
	assert.deepEqual(fs.readdirSync(uploadsDir), []);
	const backups = listResetBackups(dataDir);
	assert.equal(backups.length, 1);
	assert.deepEqual(fs.readdirSync(path.join(backups[0], "uploads")), [
		"bench.jpg",
	]);
	console.log("ok: an old instance is backed up once and reset");

	// Open the copy as the live database, as an operator who goes back would.
	closeDb();
	for (const suffix of ["", "-wal", "-shm"]) {
		fs.rmSync(`${databasePath}${suffix}`, { force: true });
	}
	fs.copyFileSync(path.join(backups[0], "openfit.db"), databasePath);
	assert.deepEqual(savedWorkouts(), ["Leg day"]);
	assert.deepEqual(db.values(sql`PRAGMA integrity_check`), [["ok"]]);
	console.log("ok: the copy includes data from the write-ahead log");
} finally {
	closeDb();
	fs.rmSync(root, { recursive: true, force: true });
}
