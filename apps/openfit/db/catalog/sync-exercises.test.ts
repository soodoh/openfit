import { asc, eq, sql } from "drizzle-orm";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { schema } from "@/db/schema";
import { createCatalog, createCatalogExercise } from "@/test/catalog";
import { database } from "@/test/db-mock";
import { addPlan, addSession, addUser } from "@/test/workout-seed";
import type { Catalog, CatalogExercise } from "./format";

vi.mock("@/db", () => import("@/test/db-mock"));

import { syncCatalog } from "./sync";

const { db, sqlite } = database;

const lookups: Partial<Catalog> = {
	equipment: [
		{ key: "barbell", name: "Barbell" },
		{ key: "cable", name: "Cable" },
	],
	muscleGroups: ["lats", "traps", "biceps", "chest"].map((key) => ({
		key,
		name: key,
	})),
	categories: [
		{ key: "strength", name: "Strength" },
		{ key: "strongman", name: "Strongman" },
	],
	repetitionUnits: [{ key: "repetitions", name: "Repetitions" }],
	weightUnits: [{ key: "kg", name: "kg" }],
};

type Exercise = Partial<CatalogExercise> & { catalogKey: string };

/** Syncs a made-up catalog of these exercises, with the lookups above unless given. */
function sync(exercises: Exercise[], other: Partial<Catalog> = {}): void {
	syncCatalog(
		createCatalog({
			...lookups,
			...other,
			exercises: exercises.map(createCatalogExercise),
		}),
	);
}

const pullUp: Exercise = {
	catalogKey: "pull-up",
	name: "Pull-Up",
	loadType: "bodyweight",
};
const chinUp: Exercise = {
	catalogKey: "chin-up",
	name: "Chin-Up",
	loadType: "bodyweight",
};
const row: Exercise = {
	catalogKey: "row",
	name: "Row",
	equipment: "barbell",
	level: "intermediate",
	instructions: ["Pull.", "Lower."],
	primaryMuscles: ["traps", "lats"],
	secondaryMuscles: ["biceps"],
	force: "pull",
	mechanic: "compound",
	loadType: "assisted",
	unassistedVersion: "pull-up",
};

/** Every exercise by name, as the app sees it, with lookups and links by name. */
function saved() {
	return db.query.exercises
		.findMany({
			orderBy: (exercise) => [asc(exercise.name), asc(exercise.id)],
			with: {
				equipment: true,
				category: true,
				primaryMuscles: {
					with: { muscleGroup: true },
					orderBy: () => sql`rowid`,
				},
				secondaryMuscles: {
					with: { muscleGroup: true },
					orderBy: () => sql`rowid`,
				},
				instructions: { orderBy: (each) => asc(each.order) },
			},
		})
		.sync()
		.map((exercise) => ({
			id: exercise.id,
			key: exercise.catalogKey,
			name: exercise.name,
			equipment: exercise.equipment?.name ?? null,
			level: exercise.level,
			instructions: exercise.instructions.map((each) => each.instruction),
			primary: exercise.primaryMuscles.map((each) => each.muscleGroup.name),
			secondary: exercise.secondaryMuscles.map((each) => each.muscleGroup.name),
			category: exercise.category.name,
			force: exercise.force,
			mechanic: exercise.mechanic,
			loadType: exercise.loadType,
			unassistedVersionId: exercise.unassistedVersionId,
			removed: exercise.archivedAt !== null,
			retired: exercise.retiredAt !== null,
		}));
}

/** The built-in exercise with this key. */
function savedByKey(key: string) {
	const exercise = saved().find((each) => each.key === key);
	if (!exercise) {
		throw new Error(`No exercise has the key "${key}"`);
	}
	return exercise;
}

function idOf(key: string): string {
	return savedByKey(key).id;
}

function lookupId(
	type: "equipment" | "muscleGroups" | "categories",
	key: string,
): string {
	const table = schema[type];
	const found = db.select().from(table).where(eq(table.catalogKey, key)).get();
	if (!found) {
		throw new Error(`No ${type} row has the key "${key}"`);
	}
	return found.id;
}

/** What an administrator's save does to columns of a built-in exercise. */
function edit(
	key: string,
	values: Partial<typeof schema.exercises.$inferInsert>,
): void {
	db.update(schema.exercises)
		.set(values)
		.where(eq(schema.exercises.catalogKey, key))
		.run();
}

/** Puts these muscles in place of the ones in one role, as the app does. */
function editMuscles(
	key: string,
	role: "exercisePrimaryMuscles" | "exerciseSecondaryMuscles",
	muscles: string[],
): void {
	const table = schema[role];
	const exerciseId = idOf(key);
	db.delete(table).where(eq(table.exerciseId, exerciseId)).run();
	for (const muscle of muscles) {
		db.insert(table)
			.values({
				id: `${role} ${muscle}`,
				exerciseId,
				muscleGroupId: lookupId("muscleGroups", muscle),
			})
			.run();
	}
}

/** Puts these instructions in place of the ones there, as the app does. */
function editInstructions(key: string, instructions: string[]): void {
	const table = schema.exerciseInstructions;
	const exerciseId = idOf(key);
	db.delete(table).where(eq(table.exerciseId, exerciseId)).run();
	for (const [order, instruction] of instructions.entries()) {
		db.insert(table)
			.values({ id: `edited ${order}`, exerciseId, order, instruction })
			.run();
	}
}

/** An exercise that isn't built in: a user's custom one, or else the instance's. */
function addOwnExercise(
	id: string,
	name: string,
	createdByUserId?: string,
): void {
	db.insert(schema.exercises)
		.values({
			id,
			name,
			createdByUserId,
			categoryId: lookupId("categories", "strength"),
		})
		.run();
}

/** How many rows this connection has ever written. */
function rowsWritten(): number {
	const { changes } = sqlite
		.prepare("select total_changes() as changes")
		.get() as { changes: number };
	return changes;
}

/** When each exercise was last changed, by key. */
function updatedAt(key: string): Date | undefined {
	return db
		.select()
		.from(schema.exercises)
		.where(eq(schema.exercises.catalogKey, key))
		.get()?.updatedAt;
}

beforeEach(() => {
	database.reset();
	vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());
afterAll(() => database.close());

describe("a new built-in exercise", () => {
	it("is created with everything the catalog says about it", () => {
		// It comes before the exercise that it links to.
		sync([{ ...row, catalogKey: "assisted-row" }, pullUp]);

		expect(saved()).toEqual([
			{
				id: expect.any(String),
				key: "pull-up",
				name: "Pull-Up",
				equipment: null,
				level: "beginner",
				instructions: [],
				primary: [],
				secondary: [],
				category: "Strength",
				force: null,
				mechanic: null,
				loadType: "bodyweight",
				unassistedVersionId: null,
				removed: false,
				retired: false,
			},
			{
				id: expect.any(String),
				key: "assisted-row",
				name: "Row",
				equipment: "Barbell",
				level: "intermediate",
				instructions: ["Pull.", "Lower."],
				primary: ["traps", "lats"],
				secondary: ["biceps"],
				category: "Strength",
				force: "pull",
				mechanic: "compound",
				loadType: "assisted",
				unassistedVersionId: idOf("pull-up"),
				removed: false,
				retired: false,
			},
		]);
	});
});

type PartCase = {
	part: string;
	/** An administrator's change to the part. */
	edit: () => void;
	/** The part as `saved` shows it after that. */
	edited: () => object;
	/** What the catalog changes about the part. */
	update: Partial<CatalogExercise>;
	/** The part as `saved` shows it with the catalog's new value. */
	updated: () => object;
	/** An administrator's change to that same value. */
	editToUpdate: () => void;
};

const parts: PartCase[] = [
	{
		part: "name",
		edit: () => edit("row", { name: "My Row" }),
		edited: () => ({ name: "My Row" }),
		update: { name: "Barbell Row" },
		updated: () => ({ name: "Barbell Row" }),
		editToUpdate: () => edit("row", { name: "Barbell Row" }),
	},
	{
		part: "equipment",
		edit: () => edit("row", { equipmentId: null }),
		edited: () => ({ equipment: null }),
		update: { equipment: "cable" },
		updated: () => ({ equipment: "Cable" }),
		editToUpdate: () =>
			edit("row", { equipmentId: lookupId("equipment", "cable") }),
	},
	{
		part: "level",
		edit: () => edit("row", { level: "expert" }),
		edited: () => ({ level: "expert" }),
		update: { level: "beginner" },
		updated: () => ({ level: "beginner" }),
		editToUpdate: () => edit("row", { level: "beginner" }),
	},
	{
		part: "instructions",
		edit: () => editInstructions("row", ["Lower.", "Pull."]),
		edited: () => ({ instructions: ["Lower.", "Pull."] }),
		update: { instructions: ["Row."] },
		updated: () => ({ instructions: ["Row."] }),
		editToUpdate: () => editInstructions("row", ["Row."]),
	},
	{
		part: "primary and secondary muscles",
		edit: () => editMuscles("row", "exerciseSecondaryMuscles", ["chest"]),
		edited: () => ({ primary: ["traps", "lats"], secondary: ["chest"] }),
		update: { primaryMuscles: ["lats"], secondaryMuscles: ["traps"] },
		updated: () => ({ primary: ["lats"], secondary: ["traps"] }),
		editToUpdate: () => {
			editMuscles("row", "exercisePrimaryMuscles", ["lats"]);
			editMuscles("row", "exerciseSecondaryMuscles", ["traps"]);
		},
	},
	{
		part: "category, force and mechanic",
		edit: () => edit("row", { force: "push" }),
		edited: () => ({
			category: "Strength",
			force: "push",
			mechanic: "compound",
		}),
		update: { category: "strongman", mechanic: "isolation" },
		updated: () => ({
			category: "Strongman",
			force: "pull",
			mechanic: "isolation",
		}),
		editToUpdate: () =>
			edit("row", {
				categoryId: lookupId("categories", "strongman"),
				mechanic: "isolation",
			}),
	},
	{
		part: "load type",
		edit: () => edit("row", { loadType: "external" }),
		edited: () => ({
			loadType: "external",
			unassistedVersionId: idOf("pull-up"),
		}),
		update: { loadType: "bodyweight", unassistedVersion: null },
		updated: () => ({ loadType: "bodyweight", unassistedVersionId: null }),
		editToUpdate: () =>
			edit("row", { loadType: "bodyweight", unassistedVersionId: null }),
	},
	{
		part: "unassisted link",
		edit: () => edit("row", { unassistedVersionId: null }),
		edited: () => ({ loadType: "assisted", unassistedVersionId: null }),
		update: { unassistedVersion: "chin-up" },
		updated: () => ({
			loadType: "assisted",
			unassistedVersionId: idOf("chin-up"),
		}),
		editToUpdate: () => edit("row", { unassistedVersionId: idOf("chin-up") }),
	},
];

describe.each(parts)("the $part of a built-in exercise", (each) => {
	const others = [pullUp, chinUp];
	const updatedRow = { ...row, ...each.update };

	beforeEach(() => sync([row, ...others]));

	it("follows the catalog, again and again, while it isn't edited", () => {
		const before = savedByKey("row");

		sync([updatedRow, ...others]);
		expect(savedByKey("row")).toEqual({ ...before, ...each.updated() });

		sync([row, ...others]);
		expect(savedByKey("row")).toEqual(before);
	});

	it("stays as edited while the catalog doesn't change it", () => {
		const before = savedByKey("row");
		each.edit();

		sync([row, ...others]);

		expect(savedByKey("row")).toEqual({ ...before, ...each.edited() });
	});

	it("stays as edited when the catalog changes it, and is still an edit after that", () => {
		const before = savedByKey("row");
		each.edit();

		sync([updatedRow, ...others]);
		sync([updatedRow, ...others]);

		expect(savedByKey("row")).toEqual({ ...before, ...each.edited() });
	});

	it("follows the catalog again when it was edited to the catalog's new value", () => {
		const before = savedByKey("row");
		each.editToUpdate();
		sync([updatedRow, ...others]);
		expect(savedByKey("row")).toEqual({ ...before, ...each.updated() });

		sync([row, ...others]);

		expect(savedByKey("row")).toEqual(before);
	});

	it("follows the catalog when it was never synced", () => {
		const before = savedByKey("row");
		each.edit();
		db.update(schema.exerciseSyncedParts).set({ parts: {} }).run();

		sync([updatedRow, ...others]);

		expect(savedByKey("row")).toEqual({ ...before, ...each.updated() });
	});
});

it("keeps an edit to one part while the others follow the catalog", () => {
	sync([row, pullUp]);
	edit("row", { name: "My Row" });

	sync([{ ...row, name: "Barbell Row", level: "expert" }, pullUp]);

	expect(savedByKey("row")).toMatchObject({ name: "My Row", level: "expert" });
});

it("doesn't take a muscle turned off and on again for an edit", () => {
	sync([row, pullUp]);
	editMuscles("row", "exercisePrimaryMuscles", ["lats", "traps"]);

	sync([{ ...row, primaryMuscles: ["chest"] }, pullUp]);

	expect(savedByKey("row")).toMatchObject({ primary: ["chest"] });
});

it("follows the catalog for an exercise that has no last synced values", () => {
	sync([row, pullUp]);
	edit("row", { name: "My Row" });
	db.delete(schema.exerciseSyncedParts).run();

	sync([row, pullUp]);
	expect(savedByKey("row")).toMatchObject({ name: "Row" });

	edit("row", { name: "My Row" });
	sync([row, pullUp]);
	expect(savedByKey("row")).toMatchObject({ name: "My Row" });
});

describe("an administrator's own lookup on a built-in exercise", () => {
	beforeEach(() => {
		sync([row, pullUp]);
		db.insert(schema.equipment).values({ id: "own", name: "cambered" }).run();
		edit("row", { equipmentId: "own" });
	});

	it("is an edit", () => {
		sync([{ ...row, equipment: "cable" }, pullUp]);

		expect(savedByKey("row")).toMatchObject({ equipment: "cambered" });
	});

	it("is no edit once it is the built-in one that the catalog gives the exercise", () => {
		const equipment = [
			...(lookups.equipment ?? []),
			{ key: "cambered-bar", name: "Cambered" },
		];
		sync([{ ...row, equipment: "cambered-bar" }, pullUp], { equipment });
		expect(savedByKey("row")).toMatchObject({ equipment: "Cambered" });

		sync([row, pullUp], { equipment });

		expect(savedByKey("row")).toMatchObject({ equipment: "Barbell" });
	});
});

it("doesn't take it for an edit when a built-in lookup gets another row", () => {
	sync([row, pullUp]);
	db.insert(schema.equipment).values({ id: "own", name: "Olympic Bar" }).run();
	db.insert(schema.muscleGroups).values({ id: "back", name: "Back" }).run();
	const renamed: Partial<Catalog> = {
		equipment: [
			{ key: "barbell", name: "Olympic Bar" },
			{ key: "cable", name: "Cable" },
		],
		muscleGroups: (lookups.muscleGroups ?? []).map((each) =>
			each.key === "lats" ? { key: "lats", name: "Back" } : each,
		),
	};
	sync([row, pullUp], renamed);
	expect(savedByKey("row")).toMatchObject({
		equipment: "Olympic Bar",
		primary: ["traps", "Back"],
	});

	sync(
		[{ ...row, equipment: "cable", primaryMuscles: ["chest"] }, pullUp],
		renamed,
	);

	expect(savedByKey("row")).toMatchObject({
		equipment: "Cable",
		primary: ["chest"],
	});
});

describe("matching exercises", () => {
	it("goes by key alone, so ids stay when two swap names", () => {
		sync([pullUp, chinUp]);
		const pullUpId = idOf("pull-up");
		const chinUpId = idOf("chin-up");

		sync([
			{ ...pullUp, name: "Chin-Up" },
			{ ...chinUp, name: "Pull-Up" },
		]);

		expect(saved()).toMatchObject([
			{ id: pullUpId, name: "Chin-Up", key: "pull-up" },
			{ id: chinUpId, name: "Pull-Up", key: "chin-up" },
		]);
	});

	it("leaves one alone whose key is not in the catalog", () => {
		sync([
			{ ...row, aliases: [{ alias: "BOR", importDefault: true }] },
			pullUp,
		]);
		const before = { exercise: savedByKey("row"), aliases: savedAliases() };

		sync([pullUp]);

		expect({ exercise: savedByKey("row"), aliases: savedAliases() }).toEqual(
			before,
		);
	});
});

describe("a retired exercise", () => {
	const retired = { ...pullUp, retired: true as const };

	it("is marked, with everything kept, and comes back as the same one", () => {
		sync([{ ...row, unassistedVersion: null }]);
		const before = savedByKey("row");
		const old = { ...row, unassistedVersion: null, retired: true as const };

		sync([old]);
		expect(savedByKey("row")).toEqual({ ...before, retired: true });

		sync([{ ...row, unassistedVersion: null }]);
		expect(savedByKey("row")).toEqual(before);
	});

	it.each([
		["before", (remove: () => void) => [remove, () => sync([retired])]],
		["after", (remove: () => void) => [() => sync([retired]), remove]],
	])("stays removed when an administrator removed it %s that", (_, inOrder) => {
		sync([pullUp]);
		const archivedAt = new Date("2026-01-01T00:00:00Z");
		for (const step of inOrder(() => edit("pull-up", { archivedAt }))) {
			step();
		}
		expect(savedByKey("pull-up")).toMatchObject({
			removed: true,
			retired: true,
		});

		sync([pullUp]);

		expect(savedByKey("pull-up")).toMatchObject({
			removed: true,
			retired: false,
		});
	});

	it("is not created where it never was, and nothing links to it", () => {
		sync([row, retired]);

		expect(saved()).toMatchObject([{ key: "row", unassistedVersionId: null }]);

		sync([row, pullUp]);

		expect(savedByKey("row").unassistedVersionId).toBe(idOf("pull-up"));
	});

	it("keeps the lookups that the catalog retires with it", () => {
		sync([row, pullUp]);
		const before = savedByKey("row");
		const retire = <Entry extends { key: string }>(
			entries: readonly Entry[] = [],
			key: string,
		) =>
			entries.map((each) =>
				each.key === key ? { ...each, retired: true as const } : each,
			);

		sync([{ ...row, retired: true }, pullUp], {
			equipment: retire(lookups.equipment, "barbell"),
			muscleGroups: retire(lookups.muscleGroups, "traps"),
		});

		expect(savedByKey("row")).toEqual({ ...before, retired: true });
	});

	it("keeps its parts when it moved to lookups that this instance never had", () => {
		sync([row, pullUp]);
		const before = savedByKey("row");
		const moved: Exercise = {
			...row,
			name: "Old Row",
			equipment: "landmine",
			primaryMuscles: ["rhomboids"],
			category: "legacy",
			retired: true,
		};
		const old = (key: string) => ({ key, name: key, retired: true as const });
		const other = {
			equipment: [...(lookups.equipment ?? []), old("landmine")],
			muscleGroups: [...(lookups.muscleGroups ?? []), old("rhomboids")],
			categories: [...(lookups.categories ?? []), old("legacy")],
		};

		sync([moved, pullUp], other);
		expect(savedByKey("row")).toEqual({
			...before,
			name: "Old Row",
			retired: true,
		});

		const written = rowsWritten();
		sync([moved, pullUp], other);
		expect(rowsWritten()).toBe(written);
	});
});

it("lets go of a retired lookup in the same sync that ends its last use", () => {
	sync([row, pullUp]);

	sync([{ ...row, equipment: "cable" }, pullUp], {
		equipment: [
			{ key: "barbell", name: "Barbell", retired: true },
			{ key: "cable", name: "Cable" },
		],
	});

	expect(
		db
			.select()
			.from(schema.equipment)
			.all()
			.map(({ name }) => name),
	).toEqual(["Cable"]);
});

describe("unassisted links", () => {
	it("don't count while the load type hides them, as after an administrator's change of it", () => {
		sync([row, pullUp]);
		// The app keeps the link stored, for when the load type is changed back.
		edit("row", { loadType: "external" });
		const external: Exercise = {
			...row,
			loadType: "external",
			unassistedVersion: null,
		};

		sync([external, pullUp]);
		sync([{ ...external, loadType: "bodyweight" }, pullUp]);

		expect(savedByKey("row")).toMatchObject({ loadType: "bodyweight" });
	});

	it("keeps an administrator's link to an exercise that isn't built in", () => {
		sync([row, pullUp]);
		addOwnExercise("own", "Ring Row");
		edit("row", { unassistedVersionId: "own" });

		sync([{ ...row, unassistedVersion: null }, pullUp]);

		expect(savedByKey("row").unassistedVersionId).toBe("own");
	});

	it("can point to an exercise that is new in the same sync, listed later", () => {
		sync([{ ...row, unassistedVersion: null }]);

		sync([row, pullUp]);

		expect(savedByKey("row").unassistedVersionId).toBe(idOf("pull-up"));
	});
});

/** Every alias as "exercise: alias", with a * on import defaults. */
function savedAliases(): string[] {
	return db
		.select({
			key: schema.exercises.catalogKey,
			alias: schema.exerciseAliases.alias,
			isImportDefault: schema.exerciseAliases.isImportDefault,
		})
		.from(schema.exerciseAliases)
		.innerJoin(
			schema.exercises,
			eq(schema.exercises.id, schema.exerciseAliases.exerciseId),
		)
		.all()
		.map(
			({ key, alias, isImportDefault }) =>
				`${key}: ${alias}${isImportDefault ? "*" : ""}`,
		)
		.sort();
}

describe("aliases", () => {
	const alias = (text: string, importDefault = false) => ({
		alias: text,
		importDefault,
	});

	it("are added, changed and removed with the catalog", () => {
		sync([{ ...pullUp, aliases: [alias("Chins"), alias("pull up bar")] }]);
		expect(savedAliases()).toEqual(["pull-up: Chins", "pull-up: pull up bar"]);

		sync([{ ...pullUp, aliases: [alias("Pull-Up Bar"), alias("PU", true)] }]);

		expect(savedAliases()).toEqual(["pull-up: PU*", "pull-up: Pull-Up Bar"]);
		expect(
			db
				.select()
				.from(schema.exerciseAliases)
				.all()
				.map(({ normalizedAlias }) => normalizedAlias)
				.sort(),
		).toEqual(["pu", "pullupbar"]);
	});

	it("let an import default move between exercises, either way", () => {
		const catalog = (pullUpHasIt: boolean) => [
			{ ...chinUp, aliases: [alias("Chins", !pullUpHasIt)] },
			{ ...pullUp, aliases: [alias("chins", pullUpHasIt)] },
		];
		sync(catalog(true));
		expect(savedAliases()).toEqual(["chin-up: Chins", "pull-up: chins*"]);

		sync(catalog(false));
		expect(savedAliases()).toEqual(["chin-up: Chins*", "pull-up: chins"]);

		sync(catalog(true));
		expect(savedAliases()).toEqual(["chin-up: Chins", "pull-up: chins*"]);
	});

	it("let an exercise that is new take over an import default", () => {
		sync([{ ...pullUp, aliases: [alias("Chins", true)] }]);

		sync([{ ...chinUp, aliases: [alias("Chins", true)] }, pullUp]);

		expect(savedAliases()).toEqual(["chin-up: Chins*"]);
	});

	it("take the import default from an exercise that the catalog no longer mentions", () => {
		sync([{ ...pullUp, aliases: [alias("Chins", true), alias("PU", true)] }]);

		sync([{ ...chinUp, aliases: [alias("Chins", true)] }]);

		expect(savedAliases()).toEqual([
			"chin-up: Chins*",
			"pull-up: Chins",
			"pull-up: PU*",
		]);
	});

	it("follow the catalog on a retired exercise, and aren't needed for one that isn't here", () => {
		sync([pullUp]);

		sync([
			{ ...pullUp, retired: true, aliases: [alias("Chins")] },
			{ ...chinUp, retired: true, aliases: [alias("Chins", true)] },
		]);

		expect(savedAliases()).toEqual(["pull-up: Chins"]);
	});

	it("stay on an exercise that an administrator renamed", () => {
		sync([{ ...pullUp, aliases: [alias("Chins")] }]);
		edit("pull-up", { name: "Mine" });

		sync([{ ...pullUp, aliases: [alias("PU")] }]);

		expect(savedAliases()).toEqual(["pull-up: PU"]);
	});
});

describe("a built-in exercise with the name of one that isn't built in", () => {
	beforeEach(async () => {
		await addUser(db, { id: "user" });
		sync([chinUp]);
	});

	it("is added next to an instance exercise, and the log names both once", () => {
		addOwnExercise("own", "pull up");

		sync([chinUp, pullUp]);
		sync([chinUp, pullUp]);

		expect(saved()).toMatchObject([
			{ key: "chin-up" },
			{ key: "pull-up", name: "Pull-Up" },
			{ id: "own", key: null, name: "pull up" },
		]);
		expect(console.warn).toHaveBeenCalledExactlyOnceWith(
			expect.stringMatching(/"Pull-Up".*"pull up"/),
		);
	});

	it("is added next to a custom exercise, which the log never mentions", () => {
		addOwnExercise("custom", "Pull-Up", "user");

		sync([chinUp, pullUp]);

		expect(
			saved()
				.filter(({ name }) => name === "Pull-Up")
				.map(({ key }) => key)
				.sort(),
		).toEqual([null, "pull-up"].sort());
		expect(console.warn).not.toHaveBeenCalled();
	});

	it("is named in the log when the catalog renames it to that", () => {
		addOwnExercise("own", "Pull-Up");

		sync([{ ...chinUp, name: "Pull-Up" }]);

		expect(saved()).toHaveLength(2);
		expect(console.warn).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining('"Pull-Up"'),
		);
	});

	it("is named in the log when the catalog brings it back", () => {
		sync([{ ...chinUp, retired: true }]);
		addOwnExercise("own", "Chin-Up");
		sync([{ ...chinUp, retired: true }]);
		expect(console.warn).not.toHaveBeenCalled();

		sync([chinUp]);

		expect(console.warn).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining('"Chin-Up"'),
		);
	});

	it.each([
		["renamed", { name: "Mine" }],
		["removed", { archivedAt: new Date(0) }],
	])(
		"is not named in the log when it comes back but an administrator %s it",
		(_, change) => {
			edit("chin-up", change);
			sync([{ ...chinUp, retired: true }]);
			addOwnExercise("own", "Chin-Up");

			sync([chinUp]);

			expect(console.warn).not.toHaveBeenCalled();
		},
	);

	it("is not named in the log when the sync fails", () => {
		addOwnExercise("own", "Pull-Up");

		expect(() =>
			sync([chinUp, pullUp, { ...row, equipment: "unknown" }]),
		).toThrow();

		expect(console.warn).not.toHaveBeenCalled();
	});
});

it("never changes logged sets or routines", async () => {
	sync([row, pullUp]);
	await addUser(db, { id: "user" });
	db.update(schema.repetitionUnits)
		.set({ id: "Repetitions" })
		.where(eq(schema.repetitionUnits.catalogKey, "repetitions"))
		.run();
	db.update(schema.weightUnits)
		.set({ id: "kg" })
		.where(eq(schema.weightUnits.catalogKey, "kg"))
		.run();
	const sets = [
		{ exerciseId: idOf("row"), order: 0, reps: 8, weight: 20 },
		{ exerciseId: idOf("pull-up"), order: 1, reps: 5, weight: 10 },
	];
	await addSession(db, {
		id: "session",
		userId: "user",
		startTime: new Date(0),
		groups: [sets],
	});
	db.insert(schema.routines)
		.values({ id: "routine", userId: "user", name: "Back" })
		.run();
	db.insert(schema.routineDays)
		.values({
			id: "day",
			userId: "user",
			routineId: "routine",
			description: "Pull",
		})
		.run();
	await addPlan(db, { userId: "user", routineDayId: "day" }, [
		{ order: 0, sets },
	]);
	const logged = () => ({
		sessions: db.select().from(schema.workoutSessions).all(),
		groups: db.select().from(schema.workoutSetGroups).all(),
		sets: db.select().from(schema.workoutSets).all(),
		routines: db.select().from(schema.routines).all(),
		days: db.select().from(schema.routineDays).all(),
	});
	const before = logged();
	expect(before.sets).toHaveLength(4);

	// A changed load type, a merge into another one, a retired one, one the
	// catalog drops, and one that comes back.
	sync([
		{ ...row, name: "Old Row", loadType: "external", unassistedVersion: null },
		{ ...pullUp, retired: true },
		{ ...chinUp, name: "Pull-Up" },
	]);
	expect(logged()).toEqual(before);
	sync([]);
	expect(logged()).toEqual(before);
	sync([row, pullUp]);
	expect(logged()).toEqual(before);
});

describe("a second run", () => {
	it("writes nothing", () => {
		const exercises: Exercise[] = [
			{
				...row,
				aliases: [
					{ alias: "BOR", importDefault: true },
					{ alias: "Rows", importDefault: false },
				],
			},
			{ ...pullUp, name: "New Name", instructions: ["Pull."] },
			{ ...chinUp, retired: true },
			{
				catalogKey: "never-here",
				retired: true,
				aliases: [{ alias: "Rows", importDefault: true }],
			},
		];
		sync([row, pullUp, chinUp]);
		edit("pull-up", { name: "Mine" });
		addOwnExercise("own", "New Name");
		sync(exercises);
		const written = rowsWritten();

		sync(exercises);

		expect(rowsWritten()).toBe(written);
	});

	it("leaves updatedAt as it is, which only an exercise that changes gets anew", () => {
		vi.useFakeTimers({ now: new Date("2026-01-01T00:00:00Z") });
		sync([row, pullUp]);
		vi.setSystemTime(new Date("2026-02-01T00:00:00Z"));

		sync([{ ...row, instructions: ["Row."] }, pullUp]);

		expect(updatedAt("row")).toEqual(new Date("2026-02-01T00:00:00Z"));
		expect(updatedAt("pull-up")).toEqual(new Date("2026-01-01T00:00:00Z"));
	});
});

describe("a failed sync", () => {
	it("undoes the lookups and the exercises, and names the exercise", () => {
		sync([row, pullUp]);
		const before = { exercises: saved(), written: savedAliases() };

		expect(() =>
			sync(
				[
					{ ...row, name: "New Name", instructions: [] },
					{ ...pullUp, equipment: "unknown" },
					chinUp,
				],
				{ equipment: [{ key: "barbell", name: "Olympic Bar" }] },
			),
		).toThrow(
			/nothing was changed: exercise "pull-up" could not be saved: .*"unknown"/,
		);

		expect({ exercises: saved(), written: savedAliases() }).toEqual(before);
	});
});
