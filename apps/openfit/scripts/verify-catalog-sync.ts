/**
 * Checks the catalog sync's transaction and rollback against the real Bun
 * SQLite driver, which the Vitest suites can't load, with made-up catalogs. In
 * `apps/openfit/`, run `bun run test:transactions`.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "drizzle-orm";
import { closeDb, db } from "@/db";
import type { Catalog } from "@/db/catalog/format";
import { syncCatalog } from "@/db/catalog/sync";
import { runMigrations } from "@/db/migrate";
import { schema } from "@/db/schema";
import { createCatalog } from "@/test/catalog";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "openfit-catalog-sync-"));
process.env.OPENFIT_DATA_DIR = dataDir;

function sync(version: string, lookups: Partial<Catalog>): void {
	syncCatalog(createCatalog({ version, ...lookups }));
}

/** Everything that a sync can write. */
function saved() {
	return {
		equipment: db
			.select({
				id: schema.equipment.id,
				name: schema.equipment.name,
				key: schema.equipment.catalogKey,
				retiredAt: schema.equipment.retiredAt,
			})
			.from(schema.equipment)
			.orderBy(schema.equipment.name)
			.all(),
		muscles: db.select().from(schema.muscleGroups).all(),
		gymEquipment: db.select().from(schema.gymEquipment).all(),
		splits: db.select().from(schema.catalogEquipmentSplits).all(),
		version: db.select().from(schema.catalogSync).all(),
	};
}

function rowsWritten(): unknown {
	return db.values(sql`SELECT total_changes()`)[0][0];
}

try {
	runMigrations();
	db.insert(schema.users)
		.values({ id: "user", name: "User", email: "user@example.com" })
		.run();
	db.insert(schema.gyms)
		.values({ id: "gym", userId: "user", name: "Garage" })
		.run();
	db.insert(schema.equipment)
		.values([
			{ id: "bar", name: "BARBELL" },
			{ id: "sled", name: "sled" },
		])
		.run();
	db.insert(schema.gymEquipment)
		.values([
			{ id: "gym bar", gymId: "gym", equipmentId: "bar" },
			{ id: "gym sled", gymId: "gym", equipmentId: "sled" },
		])
		.run();
	sync("1.0.0", {
		equipment: [
			{ key: "barbell", name: "Barbell" },
			{ key: "sled", name: "Sled" },
			{ key: "bench", name: "Bench" },
		],
	});

	// Swaps two names, one with an administrator's own row under it, and splits,
	// retires and removes equipment.
	db.insert(schema.equipment).values({ id: "own", name: "SLED" }).run();
	const equipment: Catalog["equipment"] = [
		{ key: "barbell", name: "Sled" },
		{ key: "sled", name: "Barbell", retired: true },
		{ key: "bench", name: "Bench", retired: true },
		{ key: "trap-bar", name: "Trap Bar", splitFrom: "barbell" },
	];
	const before = saved();
	assert.throws(
		() =>
			sync("2.0.0", {
				equipment,
				// The second one can't be added, after everything else was written.
				muscleGroups: [
					{ key: "lats", name: "Lats" },
					{ key: "back", name: "Lats" },
				],
			}),
		/nothing was changed: muscle_groups "back" .*UNIQUE constraint failed/,
	);
	assert.deepEqual(saved(), before);
	console.log("ok: a failed catalog sync throws and changes nothing");

	sync("2.0.0", { equipment });
	const after = saved();
	assert.deepEqual(
		after.equipment.map(({ id, name, key, retiredAt }) => ({
			id: key === "trap-bar" ? "new" : id,
			name,
			key,
			retired: retiredAt !== null,
		})),
		[
			{ id: "sled", name: "Barbell", key: "sled", retired: true },
			{ id: "own", name: "Sled", key: "barbell", retired: false },
			{ id: "new", name: "Trap Bar", key: "trap-bar", retired: false },
		],
	);
	assert.equal(after.gymEquipment.length, 3);
	assert.deepEqual(after.version, [{ id: 1, version: "2.0.0" }]);
	console.log("ok: a catalog sync commits everything together");

	const written = rowsWritten();
	sync("2.0.0", { equipment });
	sync("1.0.0", { equipment: [{ key: "cable", name: "Cable" }] });
	assert.equal(rowsWritten(), written);
	console.log("ok: a second sync and an older catalog write nothing");
} finally {
	closeDb();
	fs.rmSync(dataDir, { recursive: true, force: true });
}
