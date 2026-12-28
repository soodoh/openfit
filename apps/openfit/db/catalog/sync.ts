import { messageOf } from "@/db/error-message";
import { schema } from "@/db/schema";
import { runTransaction, type Transaction } from "@/db/transaction";
import type { Catalog } from "./format";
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

/** Syncs unless a newer catalog was synced before, and then returns its version. */
function syncUnlessOlder(
	tx: Transaction,
	catalog: Catalog,
): string | undefined {
	const last = tx.select().from(schema.catalogSync).get()?.version;
	if (isOlder(catalog.version, last ?? catalog.version)) {
		return last;
	}
	syncLookups(tx, catalog);
	removeUnusedLookups(tx, catalog);
	if (last !== catalog.version) {
		saveVersion(tx, catalog.version);
	}
	return undefined;
}

/**
 * Brings what is built in on this instance in line with `catalog`, all or
 * nothing: if it throws, the database is unchanged. A catalog older than the
 * last synced one is skipped with a warning. Only syncs the lookups so far, and
 * nothing calls it yet.
 */
export function syncCatalog(catalog: Catalog): void {
	let newerVersion: string | undefined;
	try {
		newerVersion = runTransaction((tx) => syncUnlessOlder(tx, catalog));
	} catch (error) {
		throw new Error(
			`Could not sync the Exercise catalog ${catalog.version}, so nothing was changed: ${messageOf(error)}`,
			{ cause: error },
		);
	}
	if (newerVersion) {
		console.warn(
			`[openfit] The Exercise catalog of this version, ${catalog.version}, is older than the one last synced, ${newerVersion}, so it was not synced.`,
		);
	}
}
