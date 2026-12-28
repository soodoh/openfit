/**
 * The backup an old instance gets before the one-time reset to the Exercise
 * catalog. Each step ends by renaming the backup's folder, so a start that
 * finds one left by an interrupted start knows how far it got:
 *
 * 1. `reset-backup-<date>.copying`: the database copy may be partial.
 * 2. `.migrating`: the copy is complete. The reset may or may not be applied.
 * 3. `.moving-uploads`: the reset is applied. The old uploads have been moved
 *    once the folder holds `uploads/`.
 * 4. No suffix: finished, and never touched again.
 */
import fs from "node:fs";
import path from "node:path";
import { DrizzleError, sql } from "drizzle-orm";
import { DATABASE_FILENAME, type StorageConfig } from "@/lib/config";
import type { Database } from "./index";

export type ResetBackupOptions = Pick<
	StorageConfig,
	"dataDir" | "uploadsDir"
> & {
	/** The open database. Must not be in a transaction. */
	db: Pick<Database, "run" | "values">;
	/** The reset migration's `when` in the migrations journal. */
	resetMigration: number;
	/** Applies all pending migrations, the reset's included. */
	migrate: () => void;
};

const UNFINISHED_STEPS = ["copying", "migrating", "moving-uploads"] as const;
type UnfinishedStep = (typeof UNFINISHED_STEPS)[number];
type BackupFolder = {
	/** The folder's path once the backup is finished. */
	finished: string;
	/** Where the folder is now. */
	current: string;
	step: UnfinishedStep | "finished";
};

const FOLDER_NAME = new RegExp(
	`^(reset-backup-\\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\d-\\d\\dZ(?:-\\d+)?)(?:\\.(${UNFINISHED_STEPS.join("|")}))?$`,
);

function findBackupFolders(dataDir: string): BackupFolder[] {
	if (!fs.existsSync(dataDir)) {
		return [];
	}
	const folders: BackupFolder[] = [];
	for (const entry of fs.readdirSync(dataDir, { withFileTypes: true })) {
		const match = entry.isDirectory() ? FOLDER_NAME.exec(entry.name) : null;
		if (match) {
			folders.push({
				finished: path.join(dataDir, match[1]),
				current: path.join(dataDir, entry.name),
				step: (match[2] as UnfinishedStep | undefined) ?? "finished",
			});
		}
	}
	return folders.sort((a, b) => a.finished.localeCompare(b.finished));
}

/**
 * The finished backups in the data directory, oldest first, as full paths. Each
 * holds a complete database copy. It lacks `uploads/` if the database was put
 * back or replaced before they were moved.
 */
export function listResetBackups(dataDir: string): string[] {
	return findBackupFolders(dataDir)
		.filter(({ step }) => step === "finished")
		.map(({ finished }) => finished);
}

/** Whether the database is new, from before the reset, or already reset. */
function readInstanceAge(
	db: ResetBackupOptions["db"],
	resetMigration: number,
): "new" | "old" | "reset" {
	const [table] = db.values(
		sql`SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`,
	);
	const [newest] = table
		? db.values<[number]>(
				sql`SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1`,
			)
		: [];
	if (!newest) {
		return "new";
	}
	return Number(newest[0]) < resetMigration ? "old" : "reset";
}

/** Makes a folder's entries survive a power cut, where its file system can. */
function syncFolder(folder: string): void {
	try {
		syncToDisk(folder);
	} catch {
		// Some network file systems can't sync a folder. SQLite ignores that too.
	}
}

function syncToDisk(target: string): void {
	const descriptor = fs.openSync(target, "r");
	try {
		fs.fsyncSync(descriptor);
	} finally {
		fs.closeSync(descriptor);
	}
}

function move(from: string, to: string): void {
	fs.renameSync(from, to);
	syncFolder(path.dirname(to));
	syncFolder(path.dirname(from));
}

function advance(folder: BackupFolder, step: BackupFolder["step"]): void {
	const next =
		step === "finished" ? folder.finished : `${folder.finished}.${step}`;
	move(folder.current, next);
	folder.current = next;
	folder.step = step;
}

function discard(folder: BackupFolder): void {
	if (folder.step !== "copying") {
		// Deleting can be interrupted too, and must not leave a "complete" copy.
		advance(folder, "copying");
	}
	fs.rmSync(folder.current, { recursive: true, force: true });
}

/**
 * Deals with what earlier starts left, when the database is not one they reset:
 * it is still old, or somebody put back or replaced it. The live uploads belong
 * to this database, so an earlier backup is finished without them.
 */
function settleEarlierBackups(dataDir: string): void {
	for (const folder of findBackupFolders(dataDir)) {
		if (folder.step === "copying") {
			discard(folder);
		} else if (folder.step !== "finished") {
			// This may be the only copy of what the database held back then.
			advance(folder, "finished");
		}
	}
}

function newBackupFolder(dataDir: string): BackupFolder {
	const date = new Date().toISOString().replace(/\.\d+Z$/, "Z");
	const name = path.join(dataDir, `reset-backup-${date.replaceAll(":", "-")}`);
	const taken = new Set(listResetBackups(dataDir));
	let finished = name;
	for (let count = 2; taken.has(finished); count += 1) {
		finished = `${name}-${count}`;
	}
	return { finished, current: `${finished}.copying`, step: "copying" };
}

/**
 * Finds out before the reset whether the uploads could be moved after it.
 * Never moves them, so that nothing can happen to them here.
 */
function checkUploadsCanMove(uploadsDir: string): void {
	const uploads = fs.lstatSync(uploadsDir, { throwIfNoEntry: false });
	if (!uploads) {
		return;
	}
	try {
		if (!uploads.isDirectory()) {
			throw new Error("it is not a folder");
		}
		// Moving a folder to another parent also writes to the folder itself.
		fs.accessSync(uploadsDir, fs.constants.W_OK);
		checkIsNoMount(uploadsDir);
	} catch (error) {
		throw new Error(
			`"${uploadsDir}" can't be moved (${messageOf(error)}). It must be a plain folder that OpenFit's user can write to, not a link or a mount of its own`,
			{ cause: error },
		);
	}
}

/**
 * Tries to rename a folder into itself, which no system allows. The error is
 * EINVAL for a plain folder, but EXDEV for a mount, also one on the same disk.
 */
function checkIsNoMount(folder: string): void {
	try {
		fs.renameSync(folder, path.join(folder, "mount-check"));
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EINVAL") {
			throw error;
		}
	}
}

function startBackup({
	db,
	dataDir,
	uploadsDir,
}: Pick<ResetBackupOptions, "db" | "dataDir" | "uploadsDir">): BackupFolder {
	checkUploadsCanMove(uploadsDir);
	fs.mkdirSync(dataDir, { recursive: true });
	const folder = newBackupFolder(dataDir);
	// It holds password hashes and sign-in tokens.
	fs.mkdirSync(folder.current, { mode: 0o700 });
	try {
		const copy = path.join(folder.current, DATABASE_FILENAME);
		// Unlike a file copy, this includes the write-ahead log.
		db.run(sql`VACUUM INTO ${copy}`);
		syncToDisk(copy);
		syncFolder(folder.current);
		advance(folder, "migrating");
		return folder;
	} catch (error) {
		tryToDiscard(folder);
		throw error;
	}
}

/** For use while another error is being reported, which matters more. */
function tryToDiscard(folder: BackupFolder): void {
	try {
		discard(folder);
	} catch {
		// The next start deals with it.
	}
}

function moveUploads(folder: BackupFolder, uploadsDir: string): void {
	const backedUp = path.join(folder.current, "uploads");
	// Once moved, anything in the live folder was uploaded after the reset.
	if (!fs.existsSync(backedUp)) {
		if (fs.existsSync(uploadsDir)) {
			move(uploadsDir, backedUp);
		} else {
			fs.mkdirSync(backedUp);
			syncFolder(folder.current);
		}
	}
	fs.mkdirSync(uploadsDir, { recursive: true });
}

function finishBackup(folder: BackupFolder, uploadsDir: string): void {
	try {
		if (folder.step === "migrating") {
			advance(folder, "moving-uploads");
		}
		moveUploads(folder, uploadsDir);
		advance(folder, "finished");
	} catch (error) {
		throw new Error(
			`The database was reset, but its backup in "${folder.current}" could not be finished by moving the old uploads there from "${uploadsDir}": ${messageOf(error)}. Fix this, then start OpenFit again to finish the backup.`,
			{ cause: error },
		);
	}
}

function messageOf(error: unknown): string {
	if (error instanceof DrizzleError && error.cause) {
		// Drizzle's own message names only the query, not what went wrong.
		return messageOf(error.cause);
	}
	return error instanceof Error ? error.message : String(error);
}

/**
 * Runs the migrations. An instance from before the reset first gets a copy of
 * its database, and after them its uploads are moved into the same backup. Also
 * finishes the backup of a start that was interrupted. Call it before the
 * server accepts requests, so that no new upload can be moved.
 *
 * Throws with nothing changed if the database can't be copied or a migration
 * fails. Throws after the reset if the uploads can't be moved; the next call then
 * tries that again.
 */
export function migrateWithResetBackup({
	db,
	dataDir,
	uploadsDir,
	resetMigration,
	migrate,
}: ResetBackupOptions): void {
	const age = readInstanceAge(db, resetMigration);
	let started: BackupFolder | undefined;
	if (age !== "reset") {
		try {
			settleEarlierBackups(dataDir);
			if (age === "old") {
				started = startBackup({ db, dataDir, uploadsDir });
			}
		} catch (error) {
			throw new Error(
				`Could not prepare the backup in "${dataDir}" before the one-time reset, so nothing was changed: ${messageOf(error)}. Fix this, then start OpenFit again.`,
				{ cause: error },
			);
		}
	}

	try {
		migrate();
		if (readInstanceAge(db, resetMigration) !== "reset") {
			throw new Error("The migrations did not include the one-time reset.");
		}
	} catch (error) {
		// Without this, every failing start would leave another copy.
		if (started && readInstanceAge(db, resetMigration) === "old") {
			tryToDiscard(started);
		}
		throw error;
	}

	for (const folder of findBackupFolders(dataDir)) {
		if (folder.step === "copying") {
			discard(folder);
		} else if (folder.step !== "finished") {
			finishBackup(folder, uploadsDir);
		}
	}
}
