/**
 * Checks `runTransaction` against the real Bun SQLite driver, which the Vitest
 * suites can't load. In `apps/openfit/`, run `bun run test:transactions`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { closeDb, db } from "@/db";
import { runMigrations } from "@/db/migrate";
import { schema } from "@/db/schema";
import { runTransaction, type Transaction } from "@/db/transaction";

function addEquipment(tx: Transaction, name: string): void {
	tx.insert(schema.equipment).values({ id: name, name }).run();
}

function savedNames(): string[] {
	return db
		.select()
		.from(schema.equipment)
		.all()
		.map(({ name }) => name);
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "openfit-transactions-"));
process.env.OPENFIT_DATA_DIR = dataDir;

try {
	runMigrations();

	assert.throws(
		() =>
			runTransaction((tx) => {
				addEquipment(tx, "Barbell");
				addEquipment(tx, "Dumbbell");
				throw new Error("copy failed");
			}),
		/copy failed/,
	);
	assert.deepEqual(savedNames(), []);
	console.log("ok: a failed callback leaves no rows behind");

	const asyncCallback = async (tx: Transaction) => {
		addEquipment(tx, "Barbell");
		// biome-ignore lint/plugin/no-unsafe-transaction: deliberately awaited instead of run, to check that a late write is refused
		await tx.insert(schema.equipment).values({ id: "late", name: "late" });
	};
	assert.throws(
		// @ts-expect-error -- the callback must be synchronous
		() => runTransaction(asyncCallback),
		/must be synchronous/,
	);
	// Let the callback resume, so a write after the rollback would show up.
	await sleep(0);
	assert.deepEqual(savedNames(), []);
	console.log("ok: an async callback throws and leaves no rows behind");

	const seen = runTransaction((tx) => {
		addEquipment(tx, "Barbell");
		return tx.query.equipment.findMany().sync().length;
	});
	assert.equal(seen, 1);
	assert.deepEqual(savedNames(), ["Barbell"]);
	console.log("ok: a callback sees its own writes, returns, and commits");
} finally {
	closeDb();
	fs.rmSync(dataDir, { recursive: true, force: true });
}
