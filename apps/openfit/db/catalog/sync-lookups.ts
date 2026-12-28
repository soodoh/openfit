import { and, asc, eq, exists, inArray, is, notExists, sql } from "drizzle-orm";
import {
	getTableConfig,
	type SQLiteColumn,
	SQLiteTable,
} from "drizzle-orm/sqlite-core";
import { nanoid } from "nanoid";
import { messageOf } from "@/db/error-message";
import { schema } from "@/db/schema";
import type { Transaction } from "@/db/transaction";
import type {
	CatalogEquipment,
	CatalogLookup,
	CatalogLookups,
} from "./lookups";

const LOOKUP_TYPES = [
	"equipment",
	"muscleGroups",
	"categories",
	"repetitionUnits",
	"weightUnits",
] as const satisfies (keyof CatalogLookups)[];

type LookupTable = (typeof schema)[(typeof LOOKUP_TYPES)[number]];
type LookupRow = LookupTable["$inferSelect"];

type Match = {
	entry: CatalogLookup;
	/** The row that is, or becomes, the built-in one. */
	row?: LookupRow;
	/** Rows for the same thing, whose uses move to `row`. */
	duplicates: LookupRow[];
};

/** Every column that refers to a lookup table, from the foreign keys. */
function referencesTo(table: LookupTable): SQLiteColumn[] {
	return Object.values(schema)
		.filter((value) => is(value, SQLiteTable))
		.flatMap((each) => getTableConfig(each).foreignKeys)
		.map((key) => key.reference())
		.filter(({ foreignTable }) => foreignTable === table)
		.map(({ columns }) => columns[0]);
}

/**
 * Finds the row for a catalog entry. An administrator's own row with an active
 * entry's name, ignoring case, becomes the built-in one, also when there
 * already is one under another name. A retired entry never takes a row over.
 */
function matchEntry(entry: CatalogLookup, rows: LookupRow[]): Match {
	const builtIn = rows.filter((row) => row.catalogKey === entry.key);
	const name = entry.name.toLowerCase();
	const own = entry.retired
		? []
		: rows
				.filter(
					(row) => row.catalogKey === null && row.name.toLowerCase() === name,
				)
				.sort(
					(a, b) =>
						Number(b.name === entry.name) - Number(a.name === entry.name),
				);
	const [row, ...duplicates] = [...own, ...builtIn];
	return { entry, row, duplicates };
}

type Junction = {
	table: SQLiteTable;
	owner: SQLiteColumn;
	lookup: SQLiteColumn;
};

const GYM_EQUIPMENT: Junction = {
	table: schema.gymEquipment,
	owner: schema.gymEquipment.gymId,
	lookup: schema.gymEquipment.equipmentId,
};
const PRIMARY_MUSCLES: Junction = {
	table: schema.exercisePrimaryMuscles,
	owner: schema.exercisePrimaryMuscles.exerciseId,
	lookup: schema.exercisePrimaryMuscles.muscleGroupId,
};
const SECONDARY_MUSCLES: Junction = {
	table: schema.exerciseSecondaryMuscles,
	owner: schema.exerciseSecondaryMuscles.exerciseId,
	lookup: schema.exerciseSecondaryMuscles.muscleGroupId,
};

/** Removes `id` from the gyms or exercises that have `otherId` in `other`. */
function removeWhereOwnerHas(
	tx: Transaction,
	{ table, owner, lookup }: Junction,
	id: string,
	other: Junction,
	otherId: string,
): void {
	const owners = tx
		.select({ id: other.owner })
		.from(other.table)
		.where(eq(other.lookup, otherId));
	tx.delete(table)
		.where(and(eq(lookup, id), inArray(owner, owners)))
		.run();
}

/** Moves everything that uses `from` to `to`, and deletes `from`. */
function mergeInto(
	tx: Transaction,
	table: LookupTable,
	from: string,
	to: string,
): void {
	// Whatever has both must not end up with the same one twice, nor with a
	// muscle that is both primary and secondary.
	if (table === schema.equipment) {
		removeWhereOwnerHas(tx, GYM_EQUIPMENT, from, GYM_EQUIPMENT, to);
	} else if (table === schema.muscleGroups) {
		removeWhereOwnerHas(tx, SECONDARY_MUSCLES, from, SECONDARY_MUSCLES, to);
		removeWhereOwnerHas(tx, SECONDARY_MUSCLES, from, PRIMARY_MUSCLES, to);
		removeWhereOwnerHas(tx, SECONDARY_MUSCLES, to, PRIMARY_MUSCLES, from);
		removeWhereOwnerHas(tx, PRIMARY_MUSCLES, from, PRIMARY_MUSCLES, to);
	}
	for (const column of referencesTo(table)) {
		tx.run(
			sql`update ${column.table} set ${sql.identifier(column.name)} = ${to} where ${column} = ${from}`,
		);
	}
	tx.delete(table).where(eq(table.id, from)).run();
}

/** Syncs one table, and returns the keys that it had before. */
function syncTable(
	tx: Transaction,
	table: LookupTable,
	entries: readonly CatalogLookup[],
): Set<string | null> {
	const rows = tx
		.select()
		.from(table)
		.orderBy(asc(table.createdAt), asc(table.id))
		.all();
	const matches = entries.map((entry) => matchEntry(entry, rows));

	for (const { row, duplicates } of matches) {
		if (row) {
			for (const duplicate of duplicates) {
				mergeInto(tx, table, duplicate.id, row.id);
			}
		}
	}

	const changes = matches.flatMap(({ entry, row }) => {
		if (!row) {
			return [];
		}
		const isTaken =
			entry.retired &&
			rows.some((each) => each.catalogKey === null && each.name === entry.name);
		const change = {
			// An administrator's own row keeps its name. Another entry may need the
			// retired one's old name, so it can't stay under that.
			name: isTaken ? `${entry.name} (retired)` : entry.name,
			catalogKey: entry.key,
			retiredAt: entry.retired ? (row.retiredAt ?? new Date()) : null,
		};
		const isSame =
			change.name === row.name &&
			change.catalogKey === row.catalogKey &&
			change.retiredAt === row.retiredAt;
		return isSame ? [] : [{ row, change }];
	});
	// SQLite checks uniqueness on every write, so names that move from one row to
	// another have to be free before the first of them is given its new one.
	for (const { row, change } of changes) {
		if (change.name !== row.name) {
			tx.update(table)
				.set({ name: `syncing ${row.id}` })
				.where(eq(table.id, row.id))
				.run();
		}
	}
	const save = ({ key, name }: CatalogLookup, write: () => void) => {
		try {
			write();
		} catch (error) {
			throw new Error(
				`${getTableConfig(table).name} "${key}" could not be saved as "${name}": ${messageOf(error)}`,
				{ cause: error },
			);
		}
	};
	for (const { row, change } of changes) {
		save({ key: change.catalogKey, name: change.name }, () => {
			tx.update(table).set(change).where(eq(table.id, row.id)).run();
		});
	}
	for (const { entry, row } of matches) {
		if (!row && !entry.retired) {
			save(entry, () => {
				tx.insert(table)
					.values({ id: nanoid(), name: entry.name, catalogKey: entry.key })
					.run();
			});
		}
	}

	return new Set(rows.map((row) => row.catalogKey));
}

/**
 * Gives new equipment that was split from older equipment to the gyms that have
 * the original, once per instance. `hadKeys` holds the equipment from before
 * this sync.
 */
function shareSplitEquipment(
	tx: Transaction,
	entries: readonly CatalogEquipment[],
	hadKeys: Set<string | null>,
): void {
	const splits = tx.select().from(schema.catalogEquipmentSplits).all();
	const done = new Set(splits.map((split) => split.catalogKey));
	const byKey = new Map(entries.map((entry) => [entry.key, entry]));

	/**
	 * The original that gyms here can have. One that came and was retired in
	 * releases this instance skipped never got here, but its own original did.
	 */
	const findOriginal = (key: string, skipped: string[] = []): string => {
		const entry = byKey.get(key);
		const neverHere = entry?.retired && !hadKeys.has(key) && !done.has(key);
		return neverHere && entry.splitFrom && !skipped.includes(key)
			? findOriginal(entry.splitFrom, [...skipped, key])
			: key;
	};
	const share = (entry: CatalogEquipment) => {
		if (!entry.splitFrom || entry.retired || done.has(entry.key)) {
			return;
		}
		done.add(entry.key);
		const originalKey = findOriginal(entry.splitFrom);
		const original = byKey.get(originalKey);
		if (original) {
			// It may be new too, and then the gyms have to get it first.
			share(original);
		}
		if (!hadKeys.has(entry.key)) {
			addToGymsWith(tx, originalKey, entry.key);
		}
		tx.insert(schema.catalogEquipmentSplits)
			.values({ catalogKey: entry.key })
			.run();
	};
	for (const entry of entries) {
		share(entry);
	}
}

/** Adds equipment to the gyms that have the original but not yet this. */
function addToGymsWith(
	tx: Transaction,
	originalKey: string,
	newKey: string,
): void {
	const { equipment, gymEquipment, gyms } = schema;
	const equipmentInGym = (key: string) =>
		tx
			.select({ id: gymEquipment.id })
			.from(gymEquipment)
			.innerJoin(equipment, eq(equipment.id, gymEquipment.equipmentId))
			.where(
				and(eq(gymEquipment.gymId, gyms.id), eq(equipment.catalogKey, key)),
			);
	const added = tx
		.select({ gymId: gyms.id, equipmentId: equipment.id })
		.from(gyms)
		.innerJoin(equipment, eq(equipment.catalogKey, newKey))
		.where(
			and(
				exists(equipmentInGym(originalKey)),
				notExists(equipmentInGym(newKey)),
			),
		)
		.all();
	for (const row of added) {
		tx.insert(gymEquipment)
			.values({ id: nanoid(), ...row })
			.run();
	}
}

/**
 * Creates, renames, retires and brings back the built-in equipment, muscles,
 * categories and units. Rows whose key is not in the catalog are left alone.
 * The retired ones that nothing uses stay until `removeUnusedLookups`.
 */
export function syncLookups(tx: Transaction, catalog: CatalogLookups): void {
	const hadEquipment = syncTable(tx, schema.equipment, catalog.equipment);
	shareSplitEquipment(tx, catalog.equipment, hadEquipment);
	for (const type of LOOKUP_TYPES) {
		if (type !== "equipment") {
			syncTable(tx, schema[type], catalog[type]);
		}
	}
}

/**
 * Removes the lookups that the catalog has retired and nothing uses. Runs last
 * in a sync, because a change to an exercise can end the last use of one.
 */
export function removeUnusedLookups(
	tx: Transaction,
	catalog: CatalogLookups,
): void {
	for (const type of LOOKUP_TYPES) {
		const table = schema[type];
		const retired = catalog[type].filter((entry) => entry.retired);
		if (retired.length === 0) {
			continue;
		}
		const isUnused = referencesTo(table).map((column) =>
			notExists(
				tx
					.select({ used: column })
					.from(column.table)
					.where(eq(column, table.id)),
			),
		);
		tx.delete(table)
			.where(
				and(
					inArray(
						table.catalogKey,
						retired.map((entry) => entry.key),
					),
					...isUnused,
				),
			)
			.run();
	}
}
