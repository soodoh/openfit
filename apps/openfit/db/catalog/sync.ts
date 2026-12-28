import { messageOf } from "@/db/error-message";
import { schema } from "@/db/schema";
import { runTransaction, type Transaction } from "@/db/transaction";
import type { Catalog } from "./format";
import { type NameClash, syncExercises } from "./sync-exercises";
import { removeUnusedLookups, syncLookups } from "./sync-lookups";

/** Its major, minor and patch numbers. */
function parseVersion(version: string): number[] {
	if (!/^\d+\.\d+\.\d+$/.test(version)) {
		throw new Error(`"${version}" is not a version like 1.2.3`);
	}
	return version.split(".").map(Number);
}

function isOlder(version: string, than: string): boolean {
	const numbers = parseVersion(version);
	const others = parseVersion(than);
	const index = numbers.findIndex((number, i) => number !== others[i]);
	return index !== -1 && numbers[index] < others[index];
}

function saveVersion(tx: Transaction, version: string): void {
	tx.insert(schema.catalogSync)
		.values({ id: 1, version })
		.onConflictDoUpdate({ target: schema.catalogSync.id, set: { version } })
		.run();
}

type SyncResult = {
	/** The version of the catalog synced before, if this one was skipped as older. */
	newerVersion?: string;
	nameClashes: NameClash[];
};

function syncUnlessOlder(tx: Transaction, catalog: Catalog): SyncResult {
	const last = tx.select().from(schema.catalogSync).get()?.version;
	// Without a last one this still rejects a version that can't be compared.
	if (isOlder(catalog.version, last ?? catalog.version)) {
		return { newerVersion: last, nameClashes: [] };
	}
	syncLookups(tx, catalog);
	const nameClashes = syncExercises(tx, catalog);
	removeUnusedLookups(tx, catalog);
	if (last !== catalog.version) {
		saveVersion(tx, catalog.version);
	}
	return { nameClashes };
}

/**
 * Brings what is built in on this instance in line with `catalog`, all or
 * nothing: if it throws, the database is unchanged. A catalog older than the
 * last synced one is skipped with a warning. Nothing calls it yet.
 */
export function syncCatalog(catalog: Catalog): void {
	let result: SyncResult;
	try {
		result = runTransaction((tx) => syncUnlessOlder(tx, catalog));
	} catch (error) {
		throw new Error(
			`Could not sync the Exercise catalog ${catalog.version}, so nothing was changed: ${messageOf(error)}`,
			{ cause: error },
		);
	}
	if (result.newerVersion) {
		console.warn(
			`[openfit] The Exercise catalog of this version, ${catalog.version}, is older than the one last synced, ${result.newerVersion}, so it was not synced.`,
		);
	}
	for (const { builtIn, instance } of result.nameClashes) {
		console.warn(
			`[openfit] The Exercise catalog now has "${builtIn}", and an administrator had already added "${instance}". Both were kept.`,
		);
	}
}
