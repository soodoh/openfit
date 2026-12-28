import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DrizzleError, type SQL } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	listResetBackups,
	migrateWithResetBackup,
	type ResetBackupOptions,
} from "@/db/reset-backup";
import { createDrizzle } from "@/test/test-db";

/** Made-up migrations; the last one stands for the reset. */
const MIGRATIONS = [
	{ when: 1000, sql: "CREATE TABLE workouts (name text NOT NULL)" },
	{ when: 2000, sql: "CREATE TABLE accounts (email text NOT NULL)" },
	{ when: 3000, sql: "DELETE FROM workouts" },
];
const RESET = 3000;

let root: string;
let dataDir: string;
let uploadsDir: string;
let sqlite: DatabaseSync;

/** Writes the first `count` migrations as a version of OpenFit ships them. */
function migrationsFolder(count: number): string {
	const folder = path.join(root, `migrations-${count}`);
	if (fs.existsSync(folder)) {
		return folder;
	}
	fs.mkdirSync(path.join(folder, "meta"), { recursive: true });
	const shipped = MIGRATIONS.slice(0, count);
	for (const { when, sql } of shipped) {
		fs.writeFileSync(path.join(folder, `${when}.sql`), sql);
	}
	fs.writeFileSync(
		path.join(folder, "meta", "_journal.json"),
		JSON.stringify({
			entries: shipped.map(({ when }) => ({
				tag: String(when),
				when,
				breakpoints: true,
			})),
		}),
	);
	return folder;
}

function openDatabase(): void {
	sqlite = new DatabaseSync(path.join(dataDir, "openfit.db"));
	sqlite.exec("PRAGMA journal_mode = WAL");
	// Keep every change in the write-ahead log, where a plain file copy misses it.
	sqlite.exec("PRAGMA wal_autocheckpoint = 0");
	// Only a power cut could tell the difference, and the tests are much faster.
	sqlite.exec("PRAGMA synchronous = OFF");
}

function removeDatabase(): void {
	sqlite.close();
	for (const suffix of ["", "-wal", "-shm"]) {
		fs.rmSync(path.join(dataDir, `openfit.db${suffix}`), { force: true });
	}
}

/** Starts a version from before the reset, which only runs its own migrations. */
function startOldVersion(): void {
	migrate(createDrizzle(sqlite) as never, {
		migrationsFolder: migrationsFolder(2),
	});
	fs.mkdirSync(uploadsDir, { recursive: true });
}

function startNewVersion(overrides: Partial<ResetBackupOptions> = {}): void {
	const db = createDrizzle(sqlite);
	migrateWithResetBackup({
		db,
		dataDir,
		uploadsDir,
		resetMigration: RESET,
		migrate: () =>
			migrate(db as never, { migrationsFolder: migrationsFolder(3) }),
		...overrides,
	});
}

function logWorkout(name: string): void {
	sqlite.prepare("INSERT INTO workouts VALUES (?)").run(name);
}

function workoutsIn(database: DatabaseSync): unknown[] {
	return database
		.prepare("SELECT name FROM workouts ORDER BY rowid")
		.all()
		.map(({ name }) => name);
}

function appliedMigrations(): unknown[] {
	return sqlite
		.prepare("SELECT created_at FROM __drizzle_migrations")
		.all()
		.map(({ created_at }) => created_at);
}

function upload(name: string): void {
	fs.writeFileSync(path.join(uploadsDir, name), name);
}

/** The workouts in a backup's database copy, read as an operator would. */
function databaseCopyIn(backup: string): unknown[] {
	const copy = new DatabaseSync(path.join(backup, "openfit.db"), {
		readOnly: true,
	});
	try {
		return workoutsIn(copy);
	} finally {
		copy.close();
	}
}

function contentsOf(backup: string) {
	return {
		workouts: databaseCopyIn(backup),
		uploads: fs.readdirSync(path.join(backup, "uploads")),
	};
}

function backups() {
	return listResetBackups(dataDir).map(contentsOf);
}

/** Everything in the data directory besides the live database and uploads. */
function otherEntries(): string[] {
	return fs
		.readdirSync(dataDir)
		.filter((name) => !/^(openfit\.db(-wal|-shm)?|uploads)$/.test(name));
}

/** What an interrupted or failed database copy leaves behind. */
function writePartialCopy(): void {
	const copying = otherEntries().filter((name) => name.endsWith(".copying"));
	expect(copying).toHaveLength(1);
	fs.writeFileSync(path.join(dataDir, copying[0], "openfit.db"), "SQLite");
}

class Killed extends Error {}

/**
 * Starts the new version and kills it at its `step`th change on disk. Nothing
 * it does afterwards reaches the disk, not even its cleanup. Returns whether
 * the start got that far.
 */
function startAndKill(step: number, { failMigrations = false } = {}): boolean {
	const db = createDrizzle(sqlite);
	const folder = migrationsFolder(3);
	let steps = 0;
	const reachesKill = () => {
		steps += 1;
		return steps >= step;
	};
	const killAt =
		<Args extends unknown[], Result>(
			change: (...args: Args) => Result,
			partial?: (...args: Args) => void,
		) =>
		(...args: Args): Result => {
			if (reachesKill()) {
				if (steps === step) {
					partial?.(...args);
				}
				throw new Killed();
			}
			return change(...args);
		};
	const { mkdirSync, renameSync, rmSync } = fs;
	const spies = [
		vi.spyOn(fs, "mkdirSync").mockImplementation(killAt(mkdirSync) as never),
		vi.spyOn(fs, "renameSync").mockImplementation(killAt(renameSync)),
		vi.spyOn(fs, "rmSync").mockImplementation(
			killAt(rmSync, (folder) => {
				for (const name of fs.readdirSync(folder as string)) {
					rmSync(path.join(folder as string, name), { recursive: true });
				}
			}),
		),
	];
	try {
		startNewVersion({
			db: {
				values: db.values.bind(db),
				run: killAt(
					(query: SQL) => db.run(query),
					() => {
						writePartialCopy();
					},
				),
			},
			migrate: killAt(() => {
				if (failMigrations) {
					throw new Error("migration failed");
				}
				migrate(db as never, { migrationsFolder: folder });
			}),
		});
		return false;
	} catch (error) {
		if (steps < step) {
			throw error;
		}
		return true;
	} finally {
		for (const spy of spies) {
			spy.mockRestore();
		}
	}
}

function createDataDir(): void {
	fs.mkdirSync(dataDir);
	openDatabase();
}

function removeDataDir(): void {
	sqlite.close();
	fs.chmodSync(dataDir, 0o700);
	fs.rmSync(dataDir, { recursive: true });
}

beforeEach(() => {
	// Slow, and like the database's own syncing it only matters in a power cut.
	vi.spyOn(fs, "fsyncSync").mockImplementation(() => {});
	root = fs.mkdtempSync(path.join(os.tmpdir(), "openfit-reset-backup-"));
	dataDir = path.join(root, "data");
	uploadsDir = path.join(dataDir, "uploads");
	createDataDir();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	removeDataDir();
	fs.rmSync(root, { recursive: true });
});

describe("migrateWithResetBackup", () => {
	it("backs up an old instance's whole database and uploads, then resets it", () => {
		startOldVersion();
		logWorkout("Leg day");
		upload("bench.jpg");

		startNewVersion();

		expect(backups()).toEqual([
			{ workouts: ["Leg day"], uploads: ["bench.jpg"] },
		]);
		expect(workoutsIn(sqlite)).toEqual([]);
		expect(fs.readdirSync(uploadsDir)).toEqual([]);
	});

	it("resets only once, and keeps what is added after the reset", () => {
		startOldVersion();
		upload("old.jpg");
		startNewVersion();
		logWorkout("After the reset");
		upload("new.jpg");

		startNewVersion();

		expect(backups()).toEqual([{ workouts: [], uploads: ["old.jpg"] }]);
		expect(workoutsIn(sqlite)).toEqual(["After the reset"]);
		expect(fs.readdirSync(uploadsDir)).toEqual(["new.jpg"]);
	});

	it("makes no backup of a new, empty database", () => {
		startNewVersion();
		fs.mkdirSync(uploadsDir);
		upload("new.jpg");
		startNewVersion();

		expect(otherEntries()).toEqual([]);
		expect(appliedMigrations()).toEqual([1000, 2000, 3000]);
		expect(fs.readdirSync(uploadsDir)).toEqual(["new.jpg"]);
	});

	it("lets only the runtime user read the backup", () => {
		startOldVersion();
		const umask = process.umask(0);
		try {
			startNewVersion();
		} finally {
			process.umask(umask);
		}

		const [backup] = listResetBackups(dataDir);
		expect((fs.statSync(backup).mode & 0o777).toString(8)).toBe("700");
	});

	it("dates the backup's folder", () => {
		vi.useFakeTimers({ now: new Date("2027-01-02T03:04:05.678Z") });
		startOldVersion();
		startNewVersion();

		expect(listResetBackups(dataDir)).toEqual([
			path.join(dataDir, "reset-backup-2027-01-02T03-04-05Z"),
		]);
	});

	it("backs up an instance that has no uploads folder", () => {
		startOldVersion();
		fs.rmdirSync(uploadsDir);

		startNewVersion();

		expect(backups()).toEqual([{ workouts: [], uploads: [] }]);
		expect(fs.readdirSync(uploadsDir)).toEqual([]);
	});

	it("keeps the uploads where renaming onto a folder that isn't empty works", () => {
		// As mergerfs does when the two folders are on different disks.
		const { renameSync, rmSync } = fs;
		vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
			try {
				renameSync(from, to);
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== "ENOTEMPTY") {
					throw error;
				}
				rmSync(to, { recursive: true });
				renameSync(from, to);
			}
		});
		startOldVersion();
		upload("bench.jpg");

		startNewVersion();

		expect(backups()).toEqual([{ workouts: [], uploads: ["bench.jpg"] }]);
	});

	it("makes a second backup after going back to the old version", () => {
		// The same second, so that the two backups would share a name.
		vi.useFakeTimers({ now: new Date("2027-01-02T03:04:05Z") });
		startOldVersion();
		logWorkout("Leg day");
		upload("bench.jpg");
		startNewVersion();

		// The operator restores the database copy; the uploads stay in the backup.
		const [first] = listResetBackups(dataDir);
		removeDatabase();
		fs.copyFileSync(
			path.join(first, "openfit.db"),
			path.join(dataDir, "openfit.db"),
		);
		openDatabase();
		startOldVersion();
		logWorkout("Arm day");
		upload("curl.jpg");
		startNewVersion();

		expect(backups()).toEqual([
			{ workouts: ["Leg day"], uploads: ["bench.jpg"] },
			{ workouts: ["Leg day", "Arm day"], uploads: ["curl.jpg"] },
		]);
		expect(listResetBackups(dataDir)[0]).toBe(first);
	});

	describe("when the copy fails", () => {
		function expectNothingChanged(): void {
			expect(appliedMigrations()).toEqual([1000, 2000]);
			expect(workoutsIn(sqlite)).toEqual(["Leg day"]);
			expect(fs.readdirSync(uploadsDir)).toEqual(["bench.jpg"]);
			expect(otherEntries()).toEqual([]);
		}

		beforeEach(() => {
			startOldVersion();
			logWorkout("Leg day");
			upload("bench.jpg");
		});

		it("changes nothing on a full disk, and works once there is space", () => {
			const db = createDrizzle(sqlite);
			const run = () => {
				writePartialCopy();
				// Drizzle hides SQLite's reason in the cause.
				throw new DrizzleError({
					message: "Failed to run the query 'VACUUM INTO ?'",
					cause: new Error("database or disk is full"),
				});
			};

			expect(() =>
				startNewVersion({ db: { values: db.values.bind(db), run } }),
			).toThrow(
				/Could not prepare the backup .* nothing was changed.*disk is full/,
			);
			expectNothingChanged();

			startNewVersion();
			expect(backups()).toEqual([
				{ workouts: ["Leg day"], uploads: ["bench.jpg"] },
			]);
		});

		it.skipIf(process.getuid?.() === 0)(
			"changes nothing in an unwritable data directory",
			() => {
				fs.chmodSync(dataDir, 0o500);

				expect(() => startNewVersion()).toThrow(
					/Could not prepare the backup .* nothing was changed.*EACCES/,
				);
				expectNothingChanged();
			},
		);

		it("changes nothing when the uploads are a link, which could not be moved after the reset", () => {
			const elsewhere = path.join(root, "elsewhere");
			fs.renameSync(uploadsDir, elsewhere);
			fs.symlinkSync(elsewhere, uploadsDir);

			expect(() => startNewVersion()).toThrow(
				/nothing was changed.*uploads" can't be moved.*must be a plain folder/,
			);
			expectNothingChanged();
		});

		it.skipIf(process.getuid?.() === 0)(
			"changes nothing when the uploads belong to somebody else",
			() => {
				fs.chmodSync(uploadsDir, 0o500);
				try {
					expect(() => startNewVersion()).toThrow(
						/nothing was changed.*uploads" can't be moved.*EACCES/,
					);
				} finally {
					fs.chmodSync(uploadsDir, 0o700);
				}
				expectNothingChanged();
			},
		);
	});

	describe("when the uploads can't be moved", () => {
		function failToMoveUploads(): void {
			const { renameSync } = fs;
			const spy = vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
				// Only after the reset; the check before it finds nothing wrong.
				if (from === uploadsDir && appliedMigrations().includes(RESET)) {
					throw new Error("EACCES: permission denied");
				}
				renameSync(from, to);
			});
			try {
				expect(() => startNewVersion()).toThrow(
					/database was reset, but its backup in .* could not be finished.*EACCES/,
				);
			} finally {
				spy.mockRestore();
			}
		}

		beforeEach(() => {
			startOldVersion();
			logWorkout("Leg day");
			upload("bench.jpg");
		});

		it("stops, and tries again on every start until it works", () => {
			failToMoveUploads();
			failToMoveUploads();
			expect(listResetBackups(dataDir)).toEqual([]);

			startNewVersion();

			expect(backups()).toEqual([
				{ workouts: ["Leg day"], uploads: ["bench.jpg"] },
			]);
			expect(fs.readdirSync(uploadsDir)).toEqual([]);
		});

		it("keeps the database copy if the operator goes back instead", () => {
			failToMoveUploads();
			// Back on the old version, with a database that is not the copy.
			sqlite.exec("DELETE FROM __drizzle_migrations WHERE created_at = 3000");
			logWorkout("Arm day");

			startNewVersion();

			const [first, second] = listResetBackups(dataDir);
			expect(databaseCopyIn(first)).toEqual(["Leg day"]);
			expect(contentsOf(second)).toEqual({
				workouts: ["Arm day"],
				uploads: ["bench.jpg"],
			});
		});
	});

	// Each test goes through many starts, which takes a while on a busy machine.
	describe("when a start is interrupted", { timeout: 30_000 }, () => {
		function prepare(): void {
			removeDataDir();
			createDataDir();
			startOldVersion();
			logWorkout("Leg day");
			upload("bench.jpg");
		}

		/** Finishes the job after an interruption, and checks the result. */
		function expectNextStartToFinish(): void {
			const expected = ["Leg day"];
			if (!appliedMigrations().includes(RESET)) {
				// Somebody runs the old version again in between.
				logWorkout("Arm day");
				expected.push("Arm day");
			}
			startNewVersion();
			upload("new.jpg");
			startNewVersion();

			const all = listResetBackups(dataDir);
			expect(contentsOf(all[all.length - 1])).toEqual({
				workouts: expected,
				uploads: ["bench.jpg"],
			});
			// A start killed during the migrations can't tell whether they were
			// applied, so its copy is kept too.
			for (const extra of all.slice(0, -1)) {
				expect(databaseCopyIn(extra)).toEqual(["Leg day"]);
				expect(fs.readdirSync(extra)).toEqual(["openfit.db"]);
			}
			expect(otherEntries()).toHaveLength(all.length);
			expect(workoutsIn(sqlite)).toEqual([]);
			expect(fs.readdirSync(uploadsDir)).toEqual(["new.jpg"]);
		}

		it("finishes on the next start, whichever step was interrupted", () => {
			let step = 1;
			for (prepare(); startAndKill(step); prepare()) {
				expectNextStartToFinish();
				step += 1;
			}
			// A sanity check that the steps were really interrupted.
			expect(step).toBeGreaterThan(8);
		});

		it("finishes when the next start is interrupted too", () => {
			let first = 1;
			for (prepare(); startAndKill(first); prepare()) {
				let second = 1;
				while (startAndKill(second)) {
					expectNextStartToFinish();
					prepare();
					startAndKill(first);
					second += 1;
				}
				first += 1;
			}
			expect(first).toBeGreaterThan(8);
		});

		it("never takes a partial copy for a backup, or moves uploads, if the database was then replaced", () => {
			let step = 1;
			let kept = 0;
			// Failing migrations make the start discard its complete copy as well.
			for (prepare(); killWhileMigrationsFail(step); prepare()) {
				removeDatabase();
				openDatabase();

				startNewVersion();
				startNewVersion();

				for (const backup of listResetBackups(dataDir)) {
					expect(databaseCopyIn(backup)).toEqual(["Leg day"]);
					kept += 1;
				}
				expect(otherEntries()).toHaveLength(listResetBackups(dataDir).length);
				expect(fs.readdirSync(uploadsDir)).toEqual(["bench.jpg"]);
				step += 1;
			}
			// Both kinds were met: complete copies and partial ones.
			expect(kept).toBeGreaterThan(0);
			expect(kept).toBeLessThan(step - 1);
		});

		it("keeps the copy if the reset was applied and an older database is put back", () => {
			prepare();
			// Killed right after the reset, before anything could record it.
			let step = 1;
			while (startAndKill(step) && !appliedMigrations().includes(RESET)) {
				prepare();
				step += 1;
			}
			removeDatabase();
			openDatabase();
			startOldVersion();
			logWorkout("From an older backup");

			startNewVersion();

			const [first, second] = listResetBackups(dataDir);
			expect(databaseCopyIn(first)).toEqual(["Leg day"]);
			expect(contentsOf(second)).toEqual({
				workouts: ["From an older backup"],
				uploads: ["bench.jpg"],
			});
		});

		it("doesn't collect copies while the migrations keep failing", () => {
			prepare();
			startNewVersionThatFailsToMigrate();
			startNewVersionThatFailsToMigrate();

			expect(otherEntries()).toEqual([]);
			expectNextStartToFinish();
		});

		function killWhileMigrationsFail(step: number): boolean {
			try {
				return startAndKill(step, { failMigrations: true });
			} catch (error) {
				// It ran to its end without being killed.
				expect(error).toEqual(new Error("migration failed"));
				return false;
			}
		}

		function startNewVersionThatFailsToMigrate(): void {
			expect(() =>
				startNewVersion({
					migrate: () => {
						throw new Error("migration failed");
					},
				}),
			).toThrow("migration failed");
		}
	});

	it("refuses migrations that lack the reset, and leaves the uploads alone", () => {
		startOldVersion();
		upload("bench.jpg");

		expect(() => startNewVersion({ migrate: () => {} })).toThrow(
			/did not include the one-time reset/,
		);
		expect(fs.readdirSync(uploadsDir)).toEqual(["bench.jpg"]);
	});
});

describe("listResetBackups", () => {
	it("ignores folders an operator made or renamed", () => {
		fs.mkdirSync(path.join(dataDir, "reset-backup-2027-01-02T03-04-05Z.old"));
		fs.mkdirSync(path.join(dataDir, "my-backup"));

		expect(listResetBackups(dataDir)).toEqual([]);
	});

	it("reports nothing before the data directory exists", () => {
		expect(listResetBackups(path.join(root, "missing"))).toEqual([]);
	});
});
