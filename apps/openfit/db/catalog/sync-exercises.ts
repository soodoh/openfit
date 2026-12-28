import { isDeepStrictEqual } from "node:util";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { nanoid } from "nanoid";
import { explainFailure } from "@/db/error-message";
import { schema } from "@/db/schema";
import type { Transaction } from "@/db/transaction";
import { compareParts, type ExerciseParts, muscleSet } from "./exercise-parts";
import type { Catalog, CatalogExercise } from "./format";
import { normalizeName } from "./normalize-name";

/** Two exercises that now have the same name, as each of them writes it. */
export type NameClash = { builtIn: string; instance: string };

/** Which row has which key, among the built-in ones of one kind. */
class KeyedRows {
	private readonly ids = new Map<string, string>();
	private readonly keys = new Map<string, string>();

	constructor(rows: { id: string; key: string | null }[]) {
		for (const { id, key } of rows) {
			if (key !== null) {
				this.add(key, id);
			}
		}
	}

	add(key: string, id: string): void {
		this.ids.set(key, id);
		this.keys.set(id, key);
	}

	has(key: string): boolean {
		return this.ids.has(key);
	}

	idOf(key: string): string {
		const id = this.ids.get(key);
		if (id === undefined) {
			throw new Error(`"${key}" is not in the database`);
		}
		return id;
	}

	/** A row that isn't built in gets a name that no key can have. */
	keyOf(id: string): string {
		return this.keys.get(id) ?? `own:${id}`;
	}
}

type BuiltIns = Record<
	"exercises" | "equipment" | "muscleGroups" | "categories",
	KeyedRows
>;

function findBuiltIns(tx: Transaction): BuiltIns {
	const keyed = (table: (typeof schema)[keyof BuiltIns]) =>
		new KeyedRows(
			tx
				.select({ id: table.id, key: table.catalogKey })
				.from(table)
				.where(isNotNull(table.catalogKey))
				.all(),
		);
	return {
		exercises: keyed(schema.exercises),
		equipment: keyed(schema.equipment),
		muscleGroups: keyed(schema.muscleGroups),
		categories: keyed(schema.categories),
	};
}

function save(key: string, write: () => void): void {
	explainFailure(`exercise "${key}" could not be saved`, write);
}

/**
 * What the catalog says about an exercise, as far as it can be used here. A
 * retired exercise can name a retired lookup that this instance never had or
 * no longer has, and that part is left out. An exercise that isn't here can't
 * be linked to, so there is no link until it is.
 */
function catalogParts(
	entry: CatalogExercise,
	builtIns: BuiltIns,
): Partial<ExerciseParts> {
	const isUsable = (rows: KeyedRows, keys: string[]) =>
		!entry.retired || keys.every((key) => rows.has(key));
	const {
		name,
		equipment,
		level,
		instructions,
		primaryMuscles,
		secondaryMuscles,
		category,
		force,
		mechanic,
		loadType,
		unassistedVersion: link,
	} = entry;
	return {
		name,
		level,
		instructions,
		load: {
			loadType,
			unassistedVersion:
				link !== null && builtIns.exercises.has(link) ? link : null,
		},
		...(isUsable(builtIns.equipment, equipment === null ? [] : [equipment]) && {
			equipment,
		}),
		...(isUsable(builtIns.muscleGroups, [
			...primaryMuscles,
			...secondaryMuscles,
		]) && {
			muscles: {
				primary: muscleSet(primaryMuscles),
				secondary: muscleSet(secondaryMuscles),
			},
		}),
		...(isUsable(builtIns.categories, [category]) && {
			classification: { category, force, mechanic },
		}),
	};
}

type SavedExercise = {
	row: typeof schema.exercises.$inferSelect;
	current: ExerciseParts;
	lastSynced: Partial<ExerciseParts> | null;
};

/** Every built-in exercise in the database, by key. */
function loadExercises(
	tx: Transaction,
	builtIns: BuiltIns,
): Map<string, SavedExercise> {
	const {
		exercises,
		exerciseInstructions,
		exercisePrimaryMuscles,
		exerciseSecondaryMuscles,
		exerciseSyncedParts,
	} = schema;
	const muscles = (
		table: typeof exercisePrimaryMuscles | typeof exerciseSecondaryMuscles,
	) =>
		Map.groupBy(
			tx
				.select({ exerciseId: table.exerciseId, id: table.muscleGroupId })
				.from(table)
				.innerJoin(exercises, eq(exercises.id, table.exerciseId))
				.where(isNotNull(exercises.catalogKey))
				.all(),
			(muscle) => muscle.exerciseId,
		);
	const primary = muscles(exercisePrimaryMuscles);
	const secondary = muscles(exerciseSecondaryMuscles);
	const instructions = Map.groupBy(
		tx
			.select({
				exerciseId: exerciseInstructions.exerciseId,
				instruction: exerciseInstructions.instruction,
			})
			.from(exerciseInstructions)
			.innerJoin(exercises, eq(exercises.id, exerciseInstructions.exerciseId))
			.where(isNotNull(exercises.catalogKey))
			.orderBy(asc(exerciseInstructions.order))
			.all(),
		(step) => step.exerciseId,
	);
	const toMuscleSet = (rows: { id: string }[] = []) =>
		muscleSet(rows.map(({ id }) => builtIns.muscleGroups.keyOf(id)));

	return new Map(
		tx
			.select({ row: exercises, lastSynced: exerciseSyncedParts.parts })
			.from(exercises)
			.leftJoin(
				exerciseSyncedParts,
				eq(exerciseSyncedParts.exerciseId, exercises.id),
			)
			.where(isNotNull(exercises.catalogKey))
			.all()
			.map(({ row, lastSynced }) => [
				builtIns.exercises.keyOf(row.id),
				{
					row,
					lastSynced,
					current: {
						name: row.name,
						equipment:
							row.equipmentId && builtIns.equipment.keyOf(row.equipmentId),
						level: row.level,
						instructions: (instructions.get(row.id) ?? []).map(
							({ instruction }) => instruction,
						),
						muscles: {
							primary: toMuscleSet(primary.get(row.id)),
							secondary: toMuscleSet(secondary.get(row.id)),
						},
						classification: {
							category: builtIns.categories.keyOf(row.categoryId),
							force: row.force,
							mechanic: row.mechanic,
						},
						load: {
							loadType: row.loadType,
							// The app keeps a link stored, but unused, after an
							// administrator changes the load type.
							unassistedVersion:
								row.loadType === "assisted" && row.unassistedVersionId
									? builtIns.exercises.keyOf(row.unassistedVersionId)
									: null,
						},
					},
				},
			]),
	);
}

function saveMuscles(
	tx: Transaction,
	exerciseId: string,
	entry: CatalogExercise,
	muscleGroups: KeyedRows,
): void {
	const roles = [
		[schema.exercisePrimaryMuscles, entry.primaryMuscles],
		[schema.exerciseSecondaryMuscles, entry.secondaryMuscles],
	] as const;
	for (const [table, muscles] of roles) {
		tx.delete(table).where(eq(table.exerciseId, exerciseId)).run();
		if (muscles.length > 0) {
			tx.insert(table)
				.values(
					muscles.map((key) => ({
						id: nanoid(),
						exerciseId,
						muscleGroupId: muscleGroups.idOf(key),
					})),
				)
				.run();
		}
	}
}

function saveInstructions(
	tx: Transaction,
	exerciseId: string,
	instructions: string[],
): void {
	const table = schema.exerciseInstructions;
	tx.delete(table).where(eq(table.exerciseId, exerciseId)).run();
	if (instructions.length > 0) {
		tx.insert(table)
			.values(
				instructions.map((instruction, order) => ({
					id: nanoid(),
					exerciseId,
					order,
					instruction,
				})),
			)
			.run();
	}
}

/**
 * Brings one exercise in line with the catalog, except for the parts that were
 * edited. Returns the new name it took from the catalog, if any.
 */
function syncExercise(
	tx: Transaction,
	entry: CatalogExercise,
	{ row, current, lastSynced }: SavedExercise,
	builtIns: BuiltIns,
): string | undefined {
	const { outdated, synced } = compareParts(
		current,
		lastSynced ?? {},
		catalogParts(entry, builtIns),
	);
	const { name, equipment, level, classification, load } = outdated;
	const changes = {
		...(Object.keys(outdated).length > 0 && { updatedAt: new Date() }),
		...(name !== undefined && { name }),
		...(level !== undefined && { level }),
		...(equipment !== undefined && {
			equipmentId: equipment && builtIns.equipment.idOf(equipment),
		}),
		...(classification && {
			categoryId: builtIns.categories.idOf(classification.category),
			force: classification.force,
			mechanic: classification.mechanic,
		}),
		...(load && {
			loadType: load.loadType,
			unassistedVersionId:
				load.unassistedVersion &&
				builtIns.exercises.idOf(load.unassistedVersion),
		}),
		...((row.retiredAt !== null) !== Boolean(entry.retired) && {
			retiredAt: entry.retired ? new Date() : null,
		}),
	};
	if (Object.keys(changes).length > 0) {
		tx.update(schema.exercises)
			.set(changes)
			.where(eq(schema.exercises.id, row.id))
			.run();
	}
	if (outdated.muscles) {
		// In the catalog's order, which `outdated` doesn't have.
		saveMuscles(tx, row.id, entry, builtIns.muscleGroups);
	}
	if (outdated.instructions) {
		saveInstructions(tx, row.id, outdated.instructions);
	}
	if (!isDeepStrictEqual(synced, lastSynced)) {
		tx.insert(schema.exerciseSyncedParts)
			.values({ exerciseId: row.id, parts: synced })
			.onConflictDoUpdate({
				target: schema.exerciseSyncedParts.exerciseId,
				set: { parts: synced },
			})
			.run();
	}
	return name;
}

/** Makes the aliases of these exercises the ones that the catalog gives them. */
function syncAliases(
	tx: Transaction,
	entries: CatalogExercise[],
	exercises: KeyedRows,
): void {
	const table = schema.exerciseAliases;
	const rowKey = (exerciseId: string, normalizedAlias: string) =>
		`${exerciseId} ${normalizedAlias}`;
	const wanted = entries.flatMap(({ catalogKey, aliases }) =>
		aliases.map(({ alias, importDefault }) => ({
			catalogKey,
			exerciseId: exercises.idOf(catalogKey),
			alias,
			normalizedAlias: normalizeName(alias),
			isImportDefault: importDefault,
		})),
	);
	const wantedByRow = new Map(
		wanted.map((each) => [rowKey(each.exerciseId, each.normalizedAlias), each]),
	);
	const wantedDefaults = new Set(
		wanted
			.filter((each) => each.isImportDefault)
			.map((each) => each.normalizedAlias),
	);
	const syncedIds = new Set(
		entries.map(({ catalogKey }) => exercises.idOf(catalogKey)),
	);

	// SQLite checks on every write that an alias has one import default, so the
	// old ones have to go before the first new one comes.
	const kept = new Map<string, typeof table.$inferSelect>();
	for (const row of tx.select().from(table).all()) {
		const key = rowKey(row.exerciseId, row.normalizedAlias);
		const match = wantedByRow.get(key);
		if (!match && syncedIds.has(row.exerciseId)) {
			tx.delete(table).where(eq(table.id, row.id)).run();
			continue;
		}
		const losesDefault =
			row.isImportDefault &&
			!match?.isImportDefault &&
			// An exercise that isn't in the catalog only gives way to one that is.
			(match !== undefined || wantedDefaults.has(row.normalizedAlias));
		if (losesDefault) {
			tx.update(table)
				.set({ isImportDefault: false })
				.where(eq(table.id, row.id))
				.run();
		}
		kept.set(key, {
			...row,
			isImportDefault: row.isImportDefault && !losesDefault,
		});
	}
	for (const { catalogKey, ...values } of wanted) {
		const row = kept.get(rowKey(values.exerciseId, values.normalizedAlias));
		save(catalogKey, () => {
			if (!row) {
				tx.insert(table)
					.values({ id: nanoid(), ...values })
					.run();
			} else if (
				row.alias !== values.alias ||
				row.isImportDefault !== values.isImportDefault
			) {
				tx.update(table).set(values).where(eq(table.id, row.id)).run();
			}
		});
	}
}

/**
 * The instance exercises that have one of these built-in names. Users' custom
 * exercises are private, so clashes with those are not reported.
 */
function findNameClashes(tx: Transaction, builtInNames: string[]): NameClash[] {
	if (builtInNames.length === 0) {
		return [];
	}
	const { exercises } = schema;
	const instanceNames = Map.groupBy(
		tx
			.select({ name: exercises.name })
			.from(exercises)
			.where(
				and(isNull(exercises.catalogKey), isNull(exercises.createdByUserId)),
			)
			.all()
			.map(({ name }) => name),
		normalizeName,
	);
	return builtInNames.flatMap((builtIn) =>
		(instanceNames.get(normalizeName(builtIn)) ?? []).map((instance) => ({
			builtIn,
			instance,
		})),
	);
}

/**
 * Creates, updates, retires and brings back the built-in exercises. Returns the
 * clashes of instance exercises with the ones that are new, renamed or back.
 * Runs after the lookups are synced. An exercise whose key is not in the catalog
 * is left alone, and a retired one that isn't here is not created.
 */
export function syncExercises(
	tx: Transaction,
	{ exercises: entries }: Catalog,
): NameClash[] {
	const builtIns = findBuiltIns(tx);
	const added = new Set<string>();
	for (const entry of entries) {
		const { catalogKey, name, category } = entry;
		if (!entry.retired && !builtIns.exercises.has(catalogKey)) {
			const id = nanoid();
			// The rest follows below, once every exercise that can be linked to exists.
			save(catalogKey, () => {
				tx.insert(schema.exercises)
					.values({
						id,
						catalogKey,
						name,
						categoryId: builtIns.categories.idOf(category),
					})
					.run();
			});
			builtIns.exercises.add(catalogKey, id);
			added.add(catalogKey);
		}
	}

	const saved = loadExercises(tx, builtIns);
	const newNames: string[] = [];
	for (const entry of entries) {
		const exercise = saved.get(entry.catalogKey);
		if (exercise) {
			save(entry.catalogKey, () => {
				const { row } = exercise;
				const newName = syncExercise(tx, entry, exercise, builtIns);
				const isNewHere = added.has(entry.catalogKey) || row.retiredAt !== null;
				const isHidden = entry.retired || row.archivedAt !== null;
				if (!isHidden && (newName !== undefined || isNewHere)) {
					newNames.push(newName ?? row.name);
				}
			});
		}
	}
	syncAliases(
		tx,
		entries.filter(({ catalogKey }) => saved.has(catalogKey)),
		builtIns.exercises,
	);
	return findNameClashes(tx, newNames);
}
